<#
.SYNOPSIS
  跑 A5 / A5b（审批点按）专用：临时把宿主默认预设改成会问审批，跑完**一定**还原。

.DESCRIPTION
  A5/A5b 需要宿主的审批策略是 `ask`：新建会话必须落在 read-only / workspace-write 预设上，
  越界动作（例如往工作区外写文件）才会真的弹卡。本机默认是 `danger-full-access`（never），
  所以平时永远不弹。

  这个脚本只做三件事：
    1. 备份 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`；
    2. 把 `defaultPreset:` 改成 `workspace-write`（只影响**新会话**，不动已开会话）；
    3. 跑 `tools/acceptance.mjs --only A5,A5b --approvals`，无论成功失败都还原配置并核对。

  还原在 finally 里执行：脚本中途报错、Ctrl+C 之外的异常都不会把预设留在 workspace-write。
  唯一需要人工兜底的情况是进程被强杀——备份文件就在旁边，名字带时间戳。

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File tools/a5-approval.ps1 -DryRun
  powershell -NoProfile -ExecutionPolicy Bypass -File tools/a5-approval.ps1
#>
[CmdletBinding()]
param(
  [switch]$DryRun,
  [string]$Profile = "$env:USERPROFILE\.dsh\profiles\desktop\cordis.patch.yml",
  [string]$TargetPreset = 'workspace-write',
  # 临时切预设后要跑的命令。默认跑 A5/A5b 验收；A6 用 -NodeScript tools/a6-desktop-first.mjs
  [string]$NodeScript = ''
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = "$Profile.bak-a5-$stamp"

if (-not (Test-Path $Profile)) { throw "找不到宿主配置：$Profile" }

function Read-TextPreserveBom([string]$path) {
  $bytes = [IO.File]::ReadAllBytes($path)
  $hasBom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
  return @{ Text = [IO.File]::ReadAllText($path); Bom = $hasBom }
}

function Write-TextPreserveBom([string]$path, [string]$text, [bool]$bom) {
  [IO.File]::WriteAllText($path, $text, [Text.UTF8Encoding]::new($bom))
}

$original = Read-TextPreserveBom $Profile
$pattern = '(?m)^(\s*)defaultPreset:\s*(\S+)\s*$'
$match = [regex]::Match($original.Text, $pattern)
if (-not $match.Success) { throw "配置里没有 defaultPreset 行：$Profile" }
$current = $match.Groups[2].Value
if ($current -eq $TargetPreset) { throw "defaultPreset 已经是 $TargetPreset，请先确认这是你想要的状态" }

$patched = [regex]::Replace($original.Text, $pattern, { param($m) "$($m.Groups[1].Value)defaultPreset: $TargetPreset" })

Write-Host "[a5] 配置：$Profile"
Write-Host "[a5] defaultPreset：$current → $TargetPreset（只影响新会话）"
Write-Host "[a5] 备份：$backup"

if ($DryRun) {
  Write-Host '[a5] -DryRun：不写文件、不跑验收'
  exit 0
}

Copy-Item $Profile $backup -Force
$exit = 1
try {
  Write-TextPreserveBom -path $Profile -text $patched -bom $original.Bom
  Write-Host '[a5] 已写入，开始跑 A5 / A5b（会新建会话并让模型执行一次越界写，脚本负责代答）'
  Push-Location $repo
  try {
    if ($NodeScript -ne '') {
      & node $NodeScript
    } else {
      & node tools/acceptance.mjs --only A5,A5b --approvals --out (Join-Path $repo ("docs/ACCEPTANCE-RESULT-{0}-A5.md" -f (Get-Date -Format 'yyyy-MM-dd')))
    }
    $exit = $LASTEXITCODE
  } finally {
    Pop-Location
  }
} finally {
  Copy-Item $backup $Profile -Force
  $restored = (Read-TextPreserveBom $Profile).Text
  $back = [regex]::Match($restored, $pattern)
  $now = if ($back.Success) { $back.Groups[2].Value } else { '(读不到)' }
  if ($now -ne $current) {
    Write-Warning "[a5] 还原校验失败：defaultPreset 现在是 $now，应为 $current。备份在 $backup"
    exit 2
  }
  Write-Host "[a5] 已还原 defaultPreset: $now"
}

Write-Host "[a5] 验收退出码：$exit（0 = A5/A5b 都通过）"
exit $exit
