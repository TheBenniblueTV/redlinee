# Aendert das Admin-Passwort der Download-Seite (optional – ein Passwort ist bereits eingerichtet).
# Rechtsklick -> "Mit PowerShell ausfuehren". Danach die Datei api\_password.js neu auf GitHub hochladen.
#
# Gespeichert wird nur ein Hash (PBKDF2-SHA256), nicht das Passwort selbst.
param([string]$Password = "")
$ErrorActionPreference = "Stop"

if (-not $Password) {
    $s1 = Read-Host "Neues Admin-Passwort (mind. 12 Zeichen)" -AsSecureString
    $s2 = Read-Host "Passwort wiederholen" -AsSecureString
    $p1 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s1))
    $p2 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s2))
    if ($p1 -cne $p2) { Write-Host "Die Passwoerter stimmen nicht ueberein." -ForegroundColor Yellow; pause; exit 1 }
    $Password = $p1
}
if ($Password.Length -lt 12) { Write-Host "Das Passwort muss mindestens 12 Zeichen haben." -ForegroundColor Yellow; pause; exit 1 }

$iterations = 600000
$salt = New-Object byte[] 16
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($salt)
$kdf = New-Object Security.Cryptography.Rfc2898DeriveBytes ([Text.Encoding]::UTF8.GetBytes($Password)), $salt, $iterations, ([Security.Cryptography.HashAlgorithmName]::SHA256)
$hash = $kdf.GetBytes(32)
$value = "pbkdf2-sha256`$$iterations`$$([Convert]::ToBase64String($salt))`$$([Convert]::ToBase64String($hash))"

$content = @"
// Admin password of the download site, stored only as a PBKDF2-SHA256 hash (not the password itself).
// Created by Passwort-aendern.ps1 - run it again to change the password, then upload this file to GitHub.
export const ADMIN_PASSWORD_HASH = "$value";
"@
$target = Join-Path $PSScriptRoot "api\_password.js"
[IO.File]::WriteAllText($target, $content, (New-Object Text.UTF8Encoding $false))
Write-Host "Admin-Passwort gespeichert in $target" -ForegroundColor Green
Write-Host "Jetzt api\_password.js auf GitHub hochladen (ersetzen). Vercel uebernimmt es automatisch."
