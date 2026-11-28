!macro customInstall
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SmartScanner"
  ReadRegStr $R1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ScanLite"
  ${If} $R0 == "$LOCALAPPDATA\SmartScanner\smart-scanner.exe --hidden"
  ${OrIf} $R0 == '"$LOCALAPPDATA\SmartScanner\smart-scanner.exe" --hidden'
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SmartScanner"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ScanLite" '"$INSTDIR\ScanLite.exe" --hidden'
  ${ElseIf} $R1 == "$LOCALAPPDATA\ScanLite\smart-scanner.exe --hidden"
  ${OrIf} $R1 == '"$LOCALAPPDATA\ScanLite\smart-scanner.exe" --hidden'
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ScanLite" '"$INSTDIR\ScanLite.exe" --hidden'
  ${EndIf}
!macroend
