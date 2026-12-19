#!/usr/bin/env bash
# Herhaalbare controle van refs (main, PR's, branches). Gebruik: feedback/tools/recheck.sh <uitvoermap> <ref>...
# Voorbeeld: feedback/tools/recheck.sh feedback/results/evidence/run1 origin/main refs/remotes/pr/14
# Schrijft per ref een log + een regel in summary.tsv. Tests die fm1-dsp.wasm nodig hebben worden als SKIP(no wasm) gemarkeerd
# als emcc ontbreekt (CI bouwt het wel). Draait nooit iets op hardware.
set -u
out=$1; shift; mkdir -p "$out"; : > "$out/summary.tsv"
git fetch -q origin '+refs/pull/*/head:refs/remotes/pr/*' '+refs/heads/*:refs/remotes/origin/*' 2>/dev/null
printf 'ref\tsha\tapp.js_syntax\tmake_test\tjs_pass_files\tjs_fail_files\tjs_skip_wasm\n' >> "$out/summary.tsv"
for ref in "$@"; do
  name=$(echo "$ref" | tr '/' '_'); log="$out/$name.log"; wt=$(mktemp -d)
  git worktree add -q --detach "$wt" "$ref" 2>/dev/null || { echo "ref $ref niet gevonden" | tee "$log"; continue; }
  sha=$(git -C "$wt" rev-parse --short HEAD)
  { echo "### $ref @ $sha  ($(date -u +%FT%TZ), emcc: $(command -v emcc || echo none), node $(node -v))"
    cd "$wt"
    if [ -f web-player/app.js ]; then node --check web-player/app.js && syn=ok || syn=FAIL; else syn=n/a; fi
    echo "## app.js syntax: $syn"
    if [ -f Makefile ]; then make clean >/dev/null 2>&1; make test > make.out 2>&1; mk=$?; tail -n 25 make.out | grep -E "^OK|FAIL|Error|error:" ; else mk=n/a; fi
    echo "## make test exit: $mk"
    pass=0; fail=0; skip=0
    for f in web-player/tests/*.test.mjs; do [ -e "$f" ] || continue
      r=$(node --test "$f" 2>&1)
      if echo "$r" | grep -q "ENOENT.*fm1-dsp.wasm"; then echo "SKIP(no wasm) $f"; skip=$((skip+1))
      elif echo "$r" | grep -q "^# fail 0"; then echo "PASS $f ($(echo "$r" | grep '^# pass'))"; pass=$((pass+1))
      else echo "FAIL $f"; echo "$r" | grep -E "^not ok|^    not ok|Error|expected|actual" | head -6; fail=$((fail+1)); fi
    done
    echo "## js files: pass=$pass fail=$fail skip=$skip"
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$ref" "$sha" "$syn" "$mk" "$pass" "$fail" "$skip" >> "$OLDPWD/$out/summary.tsv" 2>/dev/null || printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$ref" "$sha" "$syn" "$mk" "$pass" "$fail" "$skip" >> "$out/summary.tsv"
  } > "$log" 2>&1
  cd - >/dev/null; git worktree remove --force "$wt"
done
cat "$out/summary.tsv"
