# Show a native, topmost Windows reminder. Title and body arrive UTF-8 +
# base64 in environment variables so this script contains only ASCII.
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Windows.Forms
    $title = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([string]$env:DEEPSEEK_FOCUS_NOTIFY_TITLE_BASE64))
    $body = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([string]$env:DEEPSEEK_FOCUS_NOTIFY_BODY_BASE64))
    $owner = New-Object System.Windows.Forms.Form
    $owner.TopMost = $true
    $owner.ShowInTaskbar = $false
    $owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $owner.Size = New-Object System.Drawing.Size(1, 1)
    $owner.Opacity = 0
    $owner.Show()
    [void][System.Windows.Forms.MessageBox]::Show(
        $owner,
        $body,
        $title,
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Information,
        [System.Windows.Forms.MessageBoxDefaultButton]::Button1
    )
    $owner.Close()
    $owner.Dispose()
} catch {
    try { [Console]::Error.WriteLine($_.Exception.Message) } catch { }
    exit 1
}
