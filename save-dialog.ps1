param([string]$DefaultName = 'sayhand-session.md')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms

$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true
$owner.ShowInTaskbar = $false
$owner.StartPosition = 'CenterScreen'
$owner.Width = 1
$owner.Height = 1
$owner.Opacity = 0
$owner.Show()

$dlg = New-Object System.Windows.Forms.SaveFileDialog
$dlg.Title = '导出 sayhand 会话'
$dlg.FileName = $DefaultName
$dlg.Filter = 'Markdown 文件 (*.md)|*.md|文本文件 (*.txt)|*.txt|所有文件 (*.*)|*.*'
$dlg.DefaultExt = 'md'
$dlg.AddExtension = $true
$dlg.OverwritePrompt = $true
$dlg.RestoreDirectory = $true
try {
  $result = $dlg.ShowDialog($owner)
} finally {
  $owner.Close()
}
if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
  [Console]::Out.Write($dlg.FileName)
  exit 0
}
exit 2
