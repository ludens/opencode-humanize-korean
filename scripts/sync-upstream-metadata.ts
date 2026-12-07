import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export function nextPackageVersion(
  upstreamVersion: string,
  currentUpstreamVersion: string,
  currentPackageVersion: string,
): string {
  if (upstreamVersion !== currentUpstreamVersion) return `${upstreamVersion}-1`

  const match = /^\d+\.\d+\.\d+-(\d+)$/.exec(currentPackageVersion)
  if (!match) {
    throw new Error(`cannot bump port revision from package version: ${currentPackageVersion}`)
  }
  return `${upstreamVersion}-${Number(match[1]) + 1}`
}

export function replaceNoticeMetadata(notice: string, version: string, commit: string): string {
  const versionPattern = /^- Version: .*$/m
  const commitPattern = /^- Commit: .*$/m
  if (!versionPattern.test(notice)) throw new Error("NOTICE is missing the Version line")
  if (!commitPattern.test(notice)) throw new Error("NOTICE is missing the Commit line")

  return notice
    .replace(versionPattern, `- Version: ${version}`)
    .replace(commitPattern, `- Commit: ${commit}`)
}

function main(): void {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..")
  const skill = readFileSync(join(root, "upstream/skills/humanize-korean/SKILL.md"), "utf8")
  const versionMatch = /^version:\s*"?([^"\n]+)"?\s*$/m.exec(skill)
  if (!versionMatch) throw new Error("could not read version from upstream SKILL.md")
  const upstreamVersion = versionMatch[1].trim()

  const commit = readFileSync(join(root, "upstream/UPSTREAM_COMMIT"), "utf8").trim()
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error(`UPSTREAM_COMMIT is not a full 40-char sha: ${commit}`)
  }

  const packagePath = join(root, "package.json")
  const pkg = JSON.parse(readFileSync(packagePath, "utf8"))
  if (typeof pkg.humanizeUpstream?.version !== "string") {
    throw new Error("package.json is missing humanizeUpstream.version")
  }
  const packageVersion = nextPackageVersion(
    upstreamVersion,
    pkg.humanizeUpstream.version,
    pkg.version,
  )
  pkg.version = packageVersion
  pkg.humanizeUpstream = { ...pkg.humanizeUpstream, version: upstreamVersion, commit }
  writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`)

  const lockPath = join(root, "package-lock.json")
  const lock = JSON.parse(readFileSync(lockPath, "utf8"))
  if (!lock.packages?.[""]) throw new Error('package-lock.json is missing packages[""]')
  lock.version = packageVersion
  lock.packages[""].version = packageVersion
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`)

  const noticePath = join(root, "NOTICE")
  const notice = readFileSync(noticePath, "utf8")
  writeFileSync(noticePath, replaceNoticeMetadata(notice, upstreamVersion, commit))

  console.log(`upstream metadata: ${packageVersion} (${commit})`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main()
