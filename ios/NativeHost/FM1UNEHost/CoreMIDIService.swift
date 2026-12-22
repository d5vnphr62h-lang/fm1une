import CoreMIDI
import CryptoKit
import Foundation
import FM1UNEBridgeCore

@MainActor
final class CoreMIDIService {
    var onMessage: (([String: Any]) -> Void)?
    var onStateChange: (([String: Any]) -> Void)?

    private var client = MIDIClientRef()
    private var inputPort = MIDIPortRef()
    private var outputPort = MIDIPortRef()
    private var started = false
    private var sources: [String: MIDIEndpointRef] = [:]
    private var destinations: [String: MIDIEndpointRef] = [:]
    private var endpointIDs: [String: String] = [:]
    private var sourceContexts: [String: Unmanaged<CoreMIDISourceContext>] = [:]

    func start() throws -> [String: Any] {
        if !started {
            let clientStatus = MIDIClientCreateWithBlock("FM1UNE MIDI" as CFString, &client) { [weak self] _ in
                DispatchQueue.main.async { self?.refreshEndpoints() }
            }
            guard clientStatus == noErr else { throw BridgeError.coreMIDI(clientStatus) }

            let inputStatus = MIDIInputPortCreateWithProtocol(
                client,
                "FM1UNE Input" as CFString,
                ._1_0,
                &inputPort
            ) { [weak self] eventList, sourceRefCon in
                guard let self else { return }
                self.receive(eventList, sourceRefCon: sourceRefCon)
            }
            guard inputStatus == noErr else {
                MIDIClientDispose(client)
                client = 0
                throw BridgeError.coreMIDI(inputStatus)
            }

            let outputStatus = MIDIOutputPortCreate(client, "FM1UNE Output" as CFString, &outputPort)
            guard outputStatus == noErr else {
                MIDIPortDispose(inputPort)
                MIDIClientDispose(client)
                inputPort = 0
                client = 0
                throw BridgeError.coreMIDI(outputStatus)
            }
            started = true
        }

        refreshEndpoints()
        return descriptors()
    }

    func close() {
        guard started else { return }
        for (id, source) in sources {
            MIDIPortDisconnectSource(inputPort, source)
            sourceContexts.removeValue(forKey: id)?.release()
        }
        sources.removeAll()
        destinations.removeAll()
        endpointIDs.removeAll()
        MIDIPortDispose(inputPort)
        MIDIPortDispose(outputPort)
        MIDIClientDispose(client)
        inputPort = 0
        outputPort = 0
        client = 0
        started = false
    }

    func send(portID: String, bytes: [UInt8]) throws {
        guard let message = MIDIMessageValidator.normalize(bytes) else {
            throw BridgeError.invalidMessage
        }
        guard let destination = destinations[portID], started else {
            throw BridgeError.unknownDestination
        }

        // MIDI 1.0 Channel Voice UMP: message type 0x2, group 0, status and data bytes.
        let status = UInt32(message[0])
        let data1 = UInt32(message[1])
        let data2 = message.count == 3 ? UInt32(message[2]) : 0
        let word = (UInt32(0x2) << 28) | (status << 16) | (data1 << 8) | data2

        let allocationSize = MemoryLayout<MIDIEventList>.size + 16
        let raw = UnsafeMutableRawPointer.allocate(
            byteCount: allocationSize,
            alignment: MemoryLayout<MIDIEventList>.alignment
        )
        defer { raw.deallocate() }
        let eventList = raw.bindMemory(to: MIDIEventList.self, capacity: 1)
        let firstPacket = MIDIEventListInit(eventList, ._1_0)
        let words = [word]
        let addedPacket = words.withUnsafeBufferPointer { buffer -> UnsafeMutablePointer<MIDIEventPacket>? in
            guard let baseAddress = buffer.baseAddress else { return nil }
            return MIDIEventListAdd(eventList, allocationSize, firstPacket, 0, buffer.count, baseAddress)
        }
        guard addedPacket != nil else { throw BridgeError.packetBuildFailed }
        let statusCode = MIDISendEventList(outputPort, destination, UnsafePointer(eventList))
        guard statusCode == noErr else { throw BridgeError.coreMIDI(statusCode) }
    }

    private func refreshEndpoints() {
        guard started else { return }
        var nextSources: [String: MIDIEndpointRef] = [:]
        var nextDestinations: [String: MIDIEndpointRef] = [:]

        for index in 0..<MIDIGetNumberOfSources() {
            let endpoint = MIDIGetSource(index)
            guard endpoint != 0 else { continue }
            let uniqueID = endpointUniqueID(endpoint)
            let id = liveID(for: endpoint, direction: "input")
            if sources[id] != nil {
                nextSources[id] = endpoint
            } else {
                let context = CoreMIDISourceContext(id: id)
                let retainedContext = Unmanaged.passRetained(context)
                let status = MIDIPortConnectSource(inputPort, endpoint, retainedContext.toOpaque())
                if status == noErr {
                    sourceContexts[id] = retainedContext
                    nextSources[id] = endpoint
                    onStateChange?(["action": "connected", "port": descriptor(endpoint, id: id, type: "input")])
                } else {
                    retainedContext.release()
                    endpointIDs.removeValue(forKey: endpointIdentityKey(endpoint, direction: "input"))
                }
            }
        }

        for index in 0..<MIDIGetNumberOfDestinations() {
            let endpoint = MIDIGetDestination(index)
            guard endpoint != 0 else { continue }
            let uniqueID = endpointUniqueID(endpoint)
            let id = liveID(for: endpoint, direction: "output")
            nextDestinations[id] = endpoint
            if destinations[id] == nil {
                onStateChange?(["action": "connected", "port": descriptor(endpoint, id: id, type: "output")])
            }
        }

        for (id, endpoint) in sources where nextSources[id] == nil {
            MIDIPortDisconnectSource(inputPort, endpoint)
            sourceContexts.removeValue(forKey: id)?.release()
            onStateChange?(["action": "disconnected", "port": descriptor(endpoint, id: id, type: "input")])
            endpointIDs.removeValue(forKey: endpointIdentityKey(endpoint, direction: "input"))
        }
        for (id, endpoint) in destinations where nextDestinations[id] == nil {
            onStateChange?(["action": "disconnected", "port": descriptor(endpoint, id: id, type: "output")])
            endpointIDs.removeValue(forKey: endpointIdentityKey(endpoint, direction: "output"))
        }

        sources = nextSources
        destinations = nextDestinations
    }

    private func descriptors() -> [String: Any] {
        [
            "inputs": sources.map { descriptor($0.value, id: $0.key, type: "input") },
            "outputs": destinations.map { descriptor($0.value, id: $0.key, type: "output") }
        ]
    }

    private func descriptor(_ endpoint: MIDIEndpointRef, id: String, type: String) -> [String: Any] {
        var result: [String: Any] = [
            "id": id,
            "name": stringProperty(endpoint, key: kMIDIPropertyName) ?? "MIDI device",
            "manufacturer": stringProperty(endpoint, key: kMIDIPropertyManufacturer) ?? "",
            "type": type,
            "state": "connected"
        ]
        if let profileID = stableProfileID(endpoint) {
            result["profileId"] = profileID
        }
        return result
    }

    private func endpointUniqueID(_ endpoint: MIDIEndpointRef) -> MIDIUniqueID {
        var value: MIDIUniqueID = 0
        MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyUniqueID, &value)
        return value
    }

    private func endpointIdentityKey(_ endpoint: MIDIEndpointRef, direction: String) -> String {
        let uniqueID = endpointUniqueID(endpoint)
        return uniqueID == 0
            ? "\(direction):ephemeral:\(endpoint)"
            : "\(direction):\(uniqueID)"
    }

    private func liveID(for endpoint: MIDIEndpointRef, direction: String) -> String {
        let key = endpointIdentityKey(endpoint, direction: direction)
        if let existing = endpointIDs[key] { return existing }
        let id = UUID().uuidString.lowercased()
        endpointIDs[key] = id
        return id
    }

    private func stableProfileID(_ endpoint: MIDIEndpointRef) -> String? {
        let uniqueID = endpointUniqueID(endpoint)
        guard uniqueID != 0 else { return nil }
        let digest = SHA256.hash(data: Data("fm1une-midi-profile-v1:\(uniqueID)".utf8))
        return digest.prefix(12).map { String(format: "%02x", $0) }.joined()
    }

    private func stringProperty(_ endpoint: MIDIObjectRef, key: CFString) -> String? {
        var value: Unmanaged<CFString>?
        guard MIDIObjectGetStringProperty(endpoint, key, &value) == noErr,
              let retained = value?.takeRetainedValue() else { return nil }
        return retained as String
    }

    private nonisolated func receive(
        _ eventList: UnsafePointer<MIDIEventList>,
        sourceRefCon: UnsafeMutableRawPointer?
    ) {
        let sourceID = sourceRefCon.map {
            Unmanaged<CoreMIDISourceContext>.fromOpaque($0).takeUnretainedValue().id
        }
        guard let sourceID else { return }
        let packetCount = Int(eventList.pointee.numPackets)
        guard packetCount > 0 else { return }

        let packetOffset = MemoryLayout<MIDIEventList>.offset(of: \.packet) ?? 8
        let firstAddress = UnsafeRawPointer(eventList).advanced(by: packetOffset)
        var packet = UnsafeMutablePointer(mutating: firstAddress.assumingMemoryBound(to: MIDIEventPacket.self))

        for _ in 0..<packetCount {
            let wordCount = Int(packet.pointee.wordCount)
            let wordStorage = withUnsafeBytes(of: packet.pointee.words) { Data($0) }
            for index in 0..<wordCount {
                let word = wordStorage.withUnsafeBytes {
                    $0.loadUnaligned(fromByteOffset: index * MemoryLayout<UInt32>.size, as: UInt32.self)
                }
                guard let bytes = MIDIMessageValidator.decodeMIDI1UMPWord(word) else { continue }
                let event: [String: Any] = [
                    "portId": sourceID,
                    "data": bytes,
                    "receivedTime": ProcessInfo.processInfo.systemUptime * 1000
                ]
                DispatchQueue.main.async { [weak self] in
                    self?.onMessage?(event)
                }
            }
            packet = MIDIEventPacketNext(packet)
        }
    }
}

private final class CoreMIDISourceContext: @unchecked Sendable {
    let id: String
    init(id: String) { self.id = id }
}

enum BridgeError: Error {
    case coreMIDI(OSStatus)
    case invalidMessage
    case unknownDestination
    case packetBuildFailed

    var code: String {
        switch self {
        case .coreMIDI: return "COREMIDI_ERROR"
        case .invalidMessage: return "INVALID_MIDI_MESSAGE"
        case .unknownDestination: return "UNKNOWN_MIDI_DESTINATION"
        case .packetBuildFailed: return "MIDI_PACKET_BUILD_FAILED"
        }
    }
}
