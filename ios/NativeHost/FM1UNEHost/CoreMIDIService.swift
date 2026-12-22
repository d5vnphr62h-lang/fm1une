import CoreMIDI
import CryptoKit
import Foundation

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
    private var sourceIDs: [String: String] = [:]
    private var sourceContexts: [String: Unmanaged<CoreMIDISourceContext>] = [:]

    func start() throws -> [String: Any] {
        if !started {
            let clientStatus = MIDIClientCreateWithBlock("FM1UNE MIDI" as CFString, &client) { [weak self] _ in
                DispatchQueue.main.async { self?.refreshEndpoints() }
            }
            guard clientStatus == noErr else {
                throw BridgeError.coreMIDI(clientStatus)
            }

            let inputStatus = MIDIInputPortCreateWithBlock(client, "FM1UNE Input" as CFString, &inputPort) { [weak self] packetList, sourceRefCon in
                guard let self else { return }
                self.receive(packetList, sourceRefCon: sourceRefCon)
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
        sourceIDs.removeAll()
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

        // MIDI 1.0 packet list. The payload is small (at most three bytes in v1).
        let allocationSize = MemoryLayout<MIDIPacketList>.size + message.count + 16
        let raw = UnsafeMutableRawPointer.allocate(
            byteCount: allocationSize,
            alignment: MemoryLayout<MIDIPacketList>.alignment
        )
        defer { raw.deallocate() }
        let packetList = raw.bindMemory(to: MIDIPacketList.self, capacity: 1)
        let firstPacket = MIDIPacketListInit(packetList)
        let addedPacket = message.withUnsafeBufferPointer { buffer -> UnsafeMutablePointer<MIDIPacket>? in
            guard let baseAddress = buffer.baseAddress else { return nil }
            return MIDIPacketListAdd(
                packetList,
                allocationSize,
                firstPacket,
                0,
                UInt16(buffer.count),
                baseAddress
            )
        }
        guard addedPacket != nil else { throw BridgeError.packetBuildFailed }
        let status = MIDISend(outputPort, destination, packetList)
        guard status == noErr else { throw BridgeError.coreMIDI(status) }
    }

    private func refreshEndpoints() {
        guard started else { return }
        var nextSources: [String: MIDIEndpointRef] = [:]
        var nextDestinations: [String: MIDIEndpointRef] = [:]

        for index in 0..<MIDIGetNumberOfSources() {
            let endpoint = MIDIGetSource(index)
            guard endpoint != 0 else { continue }
            let uniqueID = endpointUniqueID(endpoint)
            let id = liveID(for: uniqueID, direction: "input")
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
                    sourceIDs.removeValue(forKey: "input:\(uniqueID)")
                }
            }
        }

        for index in 0..<MIDIGetNumberOfDestinations() {
            let endpoint = MIDIGetDestination(index)
            guard endpoint != 0 else { continue }
            let uniqueID = endpointUniqueID(endpoint)
            let id = liveID(for: uniqueID, direction: "output")
            nextDestinations[id] = endpoint
            if destinations[id] == nil {
                onStateChange?(["action": "connected", "port": descriptor(endpoint, id: id, type: "output")])
            }
        }

        for (id, endpoint) in sources where nextSources[id] == nil {
            MIDIPortDisconnectSource(inputPort, endpoint)
            sourceContexts.removeValue(forKey: id)?.release()
            onStateChange?(["action": "disconnected", "port": descriptor(endpoint, id: id, type: "input")])
            sourceIDs.removeValue(forKey: "input:\(endpointUniqueID(endpoint))")
        }
        for (id, endpoint) in destinations where nextDestinations[id] == nil {
            onStateChange?(["action": "disconnected", "port": descriptor(endpoint, id: id, type: "output")])
            sourceIDs.removeValue(forKey: "output:\(endpointUniqueID(endpoint))")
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
        [
            "id": id,
            "profileId": stableProfileID(endpoint),
            "name": stringProperty(endpoint, key: kMIDIPropertyName) ?? "MIDI device",
            "manufacturer": stringProperty(endpoint, key: kMIDIPropertyManufacturer) ?? "",
            "type": type,
            "state": "connected"
        ]
    }

    private func endpointUniqueID(_ endpoint: MIDIEndpointRef) -> MIDIUniqueID {
        var value: MIDIUniqueID = 0
        MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyUniqueID, &value)
        return value
    }

    private func liveID(for uniqueID: MIDIUniqueID, direction: String) -> String {
        let key = "\(direction):\(uniqueID)"
        if let existing = sourceIDs[key] { return existing }
        let id = UUID().uuidString.lowercased()
        sourceIDs[key] = id
        return id
    }

    private func stableProfileID(_ endpoint: MIDIEndpointRef) -> String {
        let uniqueID = endpointUniqueID(endpoint)
        let digest = SHA256.hash(data: Data("fm1une-midi-profile-v1:\(uniqueID)".utf8))
        return digest.prefix(12).map { String(format: "%02x", $0) }.joined()
    }

    private func stringProperty(_ endpoint: MIDIObjectRef, key: CFString) -> String? {
        var value: Unmanaged<CFString>?
        guard MIDIObjectGetStringProperty(endpoint, key, &value) == noErr,
              let retained = value?.takeRetainedValue() else { return nil }
        return retained as String
    }

    private nonisolated func receive(_ packetList: UnsafePointer<MIDIPacketList>, sourceRefCon: UnsafeMutableRawPointer?) {
        let sourceID = sourceRefCon.map { Unmanaged<CoreMIDISourceContext>.fromOpaque($0).takeUnretainedValue().id }
        let count = Int(packetList.pointee.numPackets)
        guard count > 0 else { return }
        let firstAddress = UnsafeRawPointer(packetList).advanced(by: MemoryLayout<UInt32>.size)
        var packet = UnsafeMutablePointer(mutating: firstAddress.assumingMemoryBound(to: MIDIPacket.self))

        for _ in 0..<count {
            let length = Int(packet.pointee.length)
            let bytes = withUnsafeBytes(of: packet.pointee.data) { raw in
                Array(raw.prefix(length))
            }
            if let message = MIDIMessageValidator.normalize(bytes) {
                guard let sourceID else { continue }
                let event: [String: Any] = [
                    "portId": sourceID,
                    "data": message,
                    "receivedTime": ProcessInfo.processInfo.systemUptime * 1000
                ]
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    self.onMessage?(event)
                }
            }
            packet = MIDIPacketNext(packet)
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
