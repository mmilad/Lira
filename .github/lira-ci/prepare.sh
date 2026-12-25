#!/usr/bin/env bash
# Executed from exact candidate checkout, from the trusted main workflow.
set -euo pipefail
: "${CI_ROOT:?}" "${EXPECTED_SHA:?}" "${GITHUB_ENV:?}"
[[ "$EXPECTED_SHA" =~ ^[0-9a-f]{40}$ ]]
[[ "$(git rev-parse HEAD)" == "$EXPECTED_SHA" ]]
[[ -z "$(git status --porcelain=v1 --untracked-files=all)" ]]
[[ "$(node --version)" == v24.22.3 ]]
mkdir -p "$CI_ROOT"/{frozen,date-fns,type-fest,npm,pw,deno,reports,git-bin}

# Fixed corpus inventory and current/historical dependency lock independently
# verified before trusting candidate-controlled manifest paths or npm metadata.
python3 "$(dirname "${BASH_SOURCE[0]}")/prepare-corpora.py" "$PWD" "$CI_ROOT"

export npm_config_cache="$CI_ROOT/npm"
export npm_config_ignore_scripts=true npm_config_audit=false npm_config_fund=false
export npm_config_update_notifier=false
touch "$CI_ROOT/empty-user.npmrc" "$CI_ROOT/empty-global.npmrc"
export npm_config_userconfig="$CI_ROOT/empty-user.npmrc"
export npm_config_globalconfig="$CI_ROOT/empty-global.npmrc"
npm ci --ignore-scripts --no-audit --no-fund
# Fresh package consumer also needs version-resolution packuments.
for package in @lezer/common@1.5.7 @lezer/highlight@1.2.5 @lezer/lr@1.4.14 @lezer/python@1.1.22 typescript@5.9.3; do
  npm view "$package" version
done
# Separate browser tooling, outside the verified candidate checkout.
(
  cd "$CI_ROOT/pw"
  npm install --ignore-scripts --no-audit --no-fund --save-exact playwright@1.66.1
  node -e 'if(require("playwright/package.json").version!=="1.66.1")process.exit(1)'
)
# Actual standard GitHub-hosted Chrome binary, not a wrapper.
# Strict integration records its SHA-256 and requires a real browser run.
chrome=/usr/local/share/chromium/chrome-linux/chrome
[[ -f "$chrome" && -x "$chrome" ]]
"$chrome" --version
# The gate intentionally tests PATH resolution. A copy of the runner Git binary
# in an isolated directory avoids unrelated /usr/bin/node/npm shadowing the
# pinned Node installation; it is the real binary, never a command wrapper.
runner_git=$(realpath "$(command -v git)")
cp --preserve=mode "$runner_git" "$CI_ROOT/git-bin/git"
cmp "$runner_git" "$CI_ROOT/git-bin/git"
"$CI_ROOT/git-bin/git" --version
# Verified official Linux Deno release zip and binary.
(
  cd "$CI_ROOT/deno"
  curl --fail --location --retry 3 --max-time 180 \
    https://github.com/denoland/deno/releases/download/v2.9.10/deno-x86_64-unknown-linux-gnu.zip \
    -o deno.zip
  printf '%s\n' '8ce63c0f2940d01c56d01c24669876398f2308ace98791f0648e882e09cb2b63  deno.zip' | sha256sum --check
  unzip -q deno.zip deno
  printf '%s\n' '33a65bff89cc744cdd766078f37b5076e0b1f3b1b3b0c18d1ef1c0025c0638c2  deno' | sha256sum --check
  ./deno --version
)
{
  echo "LIRA_VERIFY_GIT=$(realpath "$CI_ROOT/git-bin/git")"
  echo "LIRA_VERIFY_PYTHON3=$(realpath "$(command -v python3)")"
  echo "LIRA_CHROMIUM=$(realpath "$chrome")"
  echo "LIRA_VERIFY_PLAYWRIGHT=$(realpath "$CI_ROOT/pw/node_modules")"
  echo "LIRA_FROZEN_CACHE=$(realpath "$CI_ROOT/frozen")"
  echo "LIRA_REAL_CLOSED_CACHE=$(realpath "$CI_ROOT/date-fns")"
  echo "LIRA_TYPE_FEST_CACHE=$(realpath "$CI_ROOT/type-fest")"
  echo "LIRA_HISTORICAL_NPM_CACHE=$(realpath "$CI_ROOT/npm")"
  echo "LIRA_VERIFY_NPM_CACHE=$(realpath "$CI_ROOT/npm")"
  echo "LIRA_VERIFY_REPORT_DIR=$(realpath "$CI_ROOT/reports")"
  echo "npm_config_cache=$(realpath "$CI_ROOT/npm")"
  echo "npm_config_userconfig=$(realpath "$CI_ROOT/empty-user.npmrc")"
  echo "npm_config_globalconfig=$(realpath "$CI_ROOT/empty-global.npmrc")"
  echo 'npm_config_offline=true'
  echo 'npm_config_ignore_scripts=true'
  echo 'npm_config_audit=false'
  echo 'npm_config_fund=false'
  echo 'npm_config_update_notifier=false'
} >> "$GITHUB_ENV"
[[ "$(git rev-parse HEAD)" == "$EXPECTED_SHA" ]]
[[ -z "$(git status --porcelain=v1 --untracked-files=all)" ]]
