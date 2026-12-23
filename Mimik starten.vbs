' Mimik ohne Konsolenfenster starten (TARS & Schrubbi)
Set sh = CreateObject("WScript.Shell")
ordner = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = ordner
sh.Run """" & ordner & "\node_modules\electron\dist\electron.exe"" """ & ordner & """", 0, False
