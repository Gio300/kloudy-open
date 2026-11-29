# Reused owned DPAPI/ACL/atomic-write interface; hash formatting also supports inbox Windows PowerShell.
param([ValidateSet('prepare','read','write','remove','inspect','list')][string]$Action,[string]$Path,[string]$ExpectedRevision)
$ErrorActionPreference='Stop'
try {
    Add-Type -AssemblyName System.Security
    $Path=[IO.Path]::GetFullPath($Path)
    function Assert-PlainPath([string]$target) {
        $part=$target
        while($part) {
            try {$attributes=[IO.File]::GetAttributes($part)}
            catch [IO.FileNotFoundException] {$attributes=$null}
            catch [IO.DirectoryNotFoundException] {$attributes=$null}
            if($null -ne $attributes -and ($attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Linked storage is not supported'}
            $parent=[IO.Path]::GetDirectoryName($part)
            if($parent -eq $part){break};$part=$parent
        }
    }
    function Get-Revision {
        Assert-PlainPath $Path
        if(![IO.File]::Exists($Path)) {
            if([IO.Directory]::Exists($Path)){throw 'Expected a file'}
            return $null
        }
        $stream=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
        try {
            if($stream.Length -gt 32768){throw 'State too large'}
            $hash=[Security.Cryptography.SHA256]::Create()
            try {return [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}
        } finally {$stream.Dispose()}
    }
    Assert-PlainPath $Path
    if($Action -eq 'list') {
        $names=[Collections.Generic.List[string]]::new()
        if([IO.Directory]::Exists($Path)) {
            foreach($entry in [IO.Directory]::EnumerateDirectories($Path)) {
                $name=[IO.Path]::GetFileName($entry)
                if($name -cnotmatch '^[a-z0-9][a-z0-9_-]{0,31}$'){continue}
                $file=Join-Path $entry 'connection.dpapi'
                # An unsafe entry makes discovery unavailable, never deceptively empty.
                Assert-PlainPath $file
                if([IO.File]::Exists($file)){$names.Add($name)}
            }
        } elseif([IO.File]::Exists($Path)){throw 'Expected a directory'}
        [Console]::Out.Write((@{profiles=@($names | Sort-Object -CaseSensitive)} | ConvertTo-Json -Compress));exit 0
    }
    if($Action -eq 'inspect') {
        $revision=Get-Revision
        [Console]::Out.Write((@{saved=($null -ne $revision);revision=$revision} | ConvertTo-Json -Compress));exit 0
    }
    Assert-PlainPath ($Path+'.lock')
    $directory=[IO.Path]::GetDirectoryName($Path)
    if($Action -in @('prepare','write')) {
        [void][IO.Directory]::CreateDirectory($directory)
        $acl=[Security.AccessControl.DirectorySecurity]::new()
        $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl.SetOwner($sid); $acl.SetAccessRuleProtection($true,$false)
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
        $prior=Get-Acl -LiteralPath $directory
        $rules=$prior.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])
        $secured=$prior.AreAccessRulesProtected -and $prior.GetOwner([Security.Principal.SecurityIdentifier]).Value -eq $sid.Value -and $rules.Count -eq 1 -and $rules[0].IdentityReference.Value -eq $sid.Value -and $rules[0].AccessControlType -eq 'Allow' -and $rules[0].FileSystemRights -eq 'FullControl'
        if(-not $secured){Set-Acl -LiteralPath $directory -AclObject $acl}
    }
    if($Action -eq 'prepare') { [Console]::Out.Write('PREPARED') }
    elseif($Action -eq 'write') {
        $plain=[Convert]::FromBase64String([Console]::In.ReadToEnd())
        try {
            if($plain.Length -gt 16384){throw 'State too large'}
            $cipher=[Security.Cryptography.ProtectedData]::Protect($plain,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
            $temp=$Path+'.'+[Guid]::NewGuid().ToString('N')+'.tmp'
            try {
                $stream=[IO.FileStream]::new($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
                try {$stream.Write($cipher,0,$cipher.Length);$stream.Flush($true)} finally {$stream.Dispose()}
                if([IO.File]::Exists($Path)){[IO.File]::Replace($temp,$Path,[NullString]::Value)}else{[IO.File]::Move($temp,$Path)}
            } finally {if([IO.File]::Exists($temp)){[IO.File]::Delete($temp)}}
        } finally {[Array]::Clear($plain,0,$plain.Length)}
        [Console]::Out.Write('SAVED')
    } elseif($Action -eq 'read') {
        $cipher=[IO.File]::ReadAllBytes($Path)
        if($cipher.Length -gt 32768){throw 'State too large'}
        $plain=[Security.Cryptography.ProtectedData]::Unprotect($cipher,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
        try {[Console]::Out.Write([Convert]::ToBase64String($plain))} finally {[Array]::Clear($plain,0,$plain.Length)}
    } else {
        if($ExpectedRevision -cnotmatch '^[a-f0-9]{64}$'){throw 'Review required'}
        $revision=Get-Revision
        if($null -ne $revision) {
            if($revision -cne $ExpectedRevision){throw 'Connection changed since review'}
            Assert-PlainPath $Path
            [IO.File]::Delete($Path)
        }
        if([IO.File]::Exists($Path)){throw 'Removal not confirmed'}
        [Console]::Out.Write('REMOVED')
    }
} catch {[Console]::Error.Write('Protected connection unavailable.');exit 1}
