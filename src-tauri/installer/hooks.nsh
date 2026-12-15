; Kova NSIS Installer Lifecycle Hooks
; Ensures smooth upgrades from prior builds and spotless uninstalls with zero registry leftovers.

!macro NSIS_HOOK_PREINSTALL
  ; Gracefully close running Kova or legacy Gamecenter before overwriting binaries
  nsExec::ExecToLog 'taskkill /F /IM Kova.exe'
  nsExec::ExecToLog 'taskkill /F /IM gamecenter.exe'
  ; Clean up any legacy pre-rebrand startup entry
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Gamecenter"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Nothing extra required; Kova configures autostart cleanly inside Settings/Onboarding
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Ensure Kova is not running in system tray before removing files
  nsExec::ExecToLog 'taskkill /F /IM Kova.exe'
  ; Remove autostart registry keys so uninstall leaves zero leftovers
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Kova"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Gamecenter"
!macroend
