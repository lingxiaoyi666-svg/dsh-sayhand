param([string]$BaseUrl = 'http://127.0.0.1:37306')

$ErrorActionPreference = 'Stop'
Add-Type @'
using System.Runtime.InteropServices;
public class SayhandDpi {
  [DllImport("user32.dll")]
  public static extern bool SetProcessDPIAware();
}
'@
[SayhandDpi]::SetProcessDPIAware() | Out-Null
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName System.Windows.Forms

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="语音控电脑" WindowStyle="None" AllowsTransparency="True" Background="Transparent" AllowDrop="True"
        Topmost="True" ShowInTaskbar="False" ShowActivated="False" ResizeMode="NoResize"
        WindowStartupLocation="CenterScreen" SizeToContent="WidthAndHeight">
  <Border CornerRadius="22" Background="#F5242038" BorderBrush="#FF4B4560" BorderThickness="1" Padding="14,8,10,8">
    <Border.Effect>
      <DropShadowEffect BlurRadius="18" ShadowDepth="4" Opacity="0.45" Color="#000000"/>
    </Border.Effect>
    <StackPanel Orientation="Horizontal" VerticalAlignment="Center">
      <Ellipse Width="8" Height="8" Fill="#FF7C5CFF" Margin="2,0,9,0"/>
      <TextBlock Name="Grip" Text="语音控电脑" Foreground="#B3FFFFFF" FontFamily="Microsoft YaHei UI" FontSize="12.5"
                 VerticalAlignment="Center" Margin="0,0,12,0" Cursor="SizeAll" ToolTip="拖动"/>
      <Grid Width="360">
        <TextBox Name="Input" Background="Transparent" Foreground="#FFF7F5FF" CaretBrush="#FFFFFFFF"
                 BorderThickness="0" FontFamily="Microsoft YaHei UI" FontSize="14"
                 VerticalContentAlignment="Center" Height="30" Padding="2,0,2,0"
                 SelectionBrush="#807C5CFF" FocusVisualStyle="{x:Null}"/>
        <TextBlock Name="Hint" Text="输入文字，按 Enter 发送…" Foreground="#8CFFFFFF" FontFamily="Microsoft YaHei UI"
                   FontSize="14" VerticalAlignment="Center" Margin="4,0,0,0" IsHitTestVisible="False"/>
      </Grid>
      <Button Name="Attach" Content="附件" Foreground="#D9FFFFFF" Background="#2E7C5CFF" BorderThickness="0"
              FontFamily="Microsoft YaHei UI" FontSize="13" Padding="12,6" Margin="10,0,0,0" Cursor="Hand"
              Focusable="False">
        <Button.Template>
          <ControlTemplate TargetType="Button">
            <Border Name="Bd" Background="{TemplateBinding Background}" CornerRadius="15" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Bd" Property="Background" Value="#4D7C5CFF"/>
              </Trigger>
              <Trigger Property="IsPressed" Value="True">
                <Setter TargetName="Bd" Property="Background" Value="#667C5CFF"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Button.Template>
      </Button>
      <Button Name="Send" Content="发送" Foreground="White" Background="#FF7C5CFF" BorderThickness="0"
              FontFamily="Microsoft YaHei UI" FontSize="13" Padding="16,6" Margin="10,0,0,0" Cursor="Hand"
              Focusable="False">
        <Button.Template>
          <ControlTemplate TargetType="Button">
            <Border Name="Bd" Background="{TemplateBinding Background}" CornerRadius="15" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Bd" Property="Background" Value="#FF9176FF"/>
              </Trigger>
              <Trigger Property="IsPressed" Value="True">
                <Setter TargetName="Bd" Property="Background" Value="#FF6848E6"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="Bd" Property="Opacity" Value="0.45"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Button.Template>
      </Button>
    </StackPanel>
  </Border>
</Window>
'@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$window = [Windows.Markup.XamlReader]::Load($reader)
$box = $window.FindName('Input')
$hint = $window.FindName('Hint')
$send = $window.FindName('Send')
$attach = $window.FindName('Attach')
$grip = $window.FindName('Grip')

$script:DefaultHint = '输入文字，按 Enter 发送…'
$script:Files = New-Object 'System.Collections.Generic.List[string]'
$script:UpdateHint = {
  if ($box.Text.Length -gt 0) {
    $hint.Visibility = 'Collapsed'
  } else {
    $hint.Visibility = 'Visible'
    if ($script:Files.Count -gt 0) {
      $names = ($script:Files | ForEach-Object { [System.IO.Path]::GetFileName($_) }) -join '、'
      if ($names.Length -gt 34) { $names = $names.Substring(0, 34) + '…' }
      $hint.Text = '已选 ' + $script:Files.Count + ' 个附件：' + $names
    } else {
      $hint.Text = $script:DefaultHint
    }
    $hint.Foreground = [System.Windows.Media.BrushConverter]::new().ConvertFromString('#8CFFFFFF')
  }
}
$box.Add_TextChanged({ & $script:UpdateHint })

$script:SendText = {
  $t = $box.Text.Trim()
  if (-not $t -and $script:Files.Count -eq 0) { return }
  $send.IsEnabled = $false
  try {
    $body = @{ text = $t; files = @($script:Files) } | ConvertTo-Json -Compress -Depth 4
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
    $origin = $BaseUrl.TrimEnd('/')
    Invoke-RestMethod -Uri ($origin + '/dsh-sayhand/input') -Method Post -ContentType 'application/json; charset=utf-8' -Headers @{ Origin = $origin } -Body $bytes -TimeoutSec 5 | Out-Null
    $box.Clear()
    $script:Files.Clear()
    & $script:UpdateHint
  } catch {
    $hint.Text = '发送失败：' + $_.Exception.Message
    $hint.Foreground = [System.Windows.Media.BrushConverter]::new().ConvertFromString('#FFFF7B72')
    $hint.Visibility = 'Visible'
  } finally {
    $send.IsEnabled = $true
  }
}

$send.Add_Click($script:SendText)
$attach.Add_Click({
  Add-Type -AssemblyName System.Windows.Forms
  $dlg = New-Object System.Windows.Forms.OpenFileDialog
  $dlg.Title = '选择图片或文件'
  $dlg.Multiselect = $true
  $dlg.Filter = '图片和文本文件|*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.gif;*.txt;*.md;*.json;*.csv;*.log;*.py;*.js;*.ts;*.toml;*.yaml;*.yml;*.xml;*.html;*.css|所有文件|*.*'
  if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    foreach ($f in $dlg.FileNames) {
      if (-not $script:Files.Contains($f)) { $script:Files.Add($f) }
    }
    & $script:UpdateHint
  }
})
$box.Add_KeyDown({
  param($s, $e)
  if ($e.Key -eq [System.Windows.Input.Key]::Return) {
    $e.Handled = $true
    & $script:SendText
  }
  if ($e.Key -eq [System.Windows.Input.Key]::V -and ([System.Windows.Input.Keyboard]::Modifiers -band [System.Windows.Input.ModifierKeys]::Control)) {
    $got = $false
    try {
      $drop = [System.Windows.Forms.Clipboard]::GetFileDropList()
      if ($drop.Count -gt 0) {
        foreach ($f in $drop) { if (-not $script:Files.Contains($f)) { $script:Files.Add($f) } }
        $got = $true
      } elseif ([System.Windows.Forms.Clipboard]::ContainsImage()) {
        $dir = if ($env:DSH_HOME) { Join-Path $env:DSH_HOME 'sayhand-plugin' } else { $PSScriptRoot }
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        $img = [System.Windows.Forms.Clipboard]::GetImage()
        $path = Join-Path $dir ('pasted-' + [DateTime]::Now.ToString('yyyyMMdd-HHmmss') + '.png')
        $img.Save($path, [System.Windows.Forms.Imaging.ImageFormat]::Png)
        if (-not $script:Files.Contains($path)) { $script:Files.Add($path) }
        $got = $true
      }
    } catch {}
    if ($got) { $e.Handled = $true; & $script:UpdateHint }
  }
})
$window.Add_Drop({
  param($s, $e)
  try {
    foreach ($f in $e.Data.GetData([System.Windows.Forms.DataFormats]::FileDrop)) {
      if (-not $script:Files.Contains($f)) { $script:Files.Add($f) }
    }
    & $script:UpdateHint
  } catch {}
})
$grip.Add_MouseLeftButtonDown({ try { $window.DragMove() } catch {} })

$placeTimer = New-Object System.Windows.Threading.DispatcherTimer
$placeTimer.Interval = [TimeSpan]::FromMilliseconds(60)
$placeTimer.Add_Tick({
  $placeTimer.Stop()
  $window.UpdateLayout()
  $window.Top = 52
})
$window.Add_Loaded({ $placeTimer.Start() })
$window.ShowDialog() | Out-Null
