param([int]$Port = 8791, [string]$Root = (Join-Path $PSScriptRoot '..'))

$Root = (Resolve-Path $Root).Path
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Output "Serving $Root at http://localhost:$Port/"

$mime = @{
    '.html'='text/html'; '.js'='application/javascript'; '.css'='text/css';
    '.json'='application/json'; '.svg'='image/svg+xml'; '.ico'='image/x-icon'
}

try {
    while ($listener.IsListening) {
        $ctx = $listener.GetContext()
        $req = $ctx.Request
        $res = $ctx.Response
        try {
            $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
            if ($path -eq '/') { $path = '/index.html' }
            $full = Join-Path $Root ($path.TrimStart('/'))
            $full = [System.IO.Path]::GetFullPath($full)
            if (-not $full.StartsWith($Root)) { $res.StatusCode = 403; $res.Close(); continue }
            if (-not (Test-Path $full) -or (Get-Item $full).PSIsContainer) {
                $res.StatusCode = 404
                $bytes = [System.Text.Encoding]::UTF8.GetBytes("Not found: $path")
                $res.OutputStream.Write($bytes, 0, $bytes.Length)
                $res.Close(); continue
            }
            $ext = [System.IO.Path]::GetExtension($full)
            $ct = $mime[$ext]
            if (-not $ct) { $ct = 'application/octet-stream' }
            $res.ContentType = $ct
            $bytes = [System.IO.File]::ReadAllBytes($full)
            $res.ContentLength64 = $bytes.Length
            $res.OutputStream.Write($bytes, 0, $bytes.Length)
            $res.Close()
        } catch {
            try { $res.StatusCode = 500; $res.Close() } catch {}
        }
    }
} finally {
    $listener.Stop()
}
