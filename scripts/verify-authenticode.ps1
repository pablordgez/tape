param([Parameter(Mandatory = $true)][string]$Path)
$signature = Get-AuthenticodeSignature -LiteralPath $Path
if ($signature.Status -ne 'Valid') {
  Write-Error "Authenticode signature is $($signature.Status): $Path"
  exit 1
}
Write-Output $signature.SignerCertificate.Thumbprint
