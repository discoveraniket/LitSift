' Silent launcher for LitSift PyMuPDF4LLM Helper
' Launches start_helper.bat in hidden mode (SW_HIDE = 0) with zero console window flash.
Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
batPath = scriptDir & "\start_helper.bat"
WshShell.Run Chr(34) & batPath & Chr(34), 0, False
