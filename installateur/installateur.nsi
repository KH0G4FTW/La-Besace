; Installateur de La Besace. Pour le compte de l'utilisateur seulement : pas besoin d'être administrateur,
; et l'app peut remplacer son propre programme quand une nouvelle version sort.
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
Name "La Besace"
OutFile "${SORTIE}"
InstallDir "$LOCALAPPDATA\Programs\La Besace"
InstallDirRegKey HKCU "Software\LaBesace" "Dossier"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "La Besace ${VERSION}, outil de fan non affilié à Ankama"
VIProductVersion "${VERSION4}"
VIAddVersionKey /LANG=1036 "ProductName" "La Besace"
VIAddVersionKey /LANG=1036 "FileDescription" "Installateur de La Besace"
VIAddVersionKey /LANG=1036 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1036 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1036 "LegalCopyright" ""
!define MUI_ICON "..\icon.ico"
!define MUI_UNICON "..\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Installer La Besace"
!define MUI_WELCOMEPAGE_TEXT "La Besace est une boîte à outils pour Dofus : équipement et panoplies, quêtes, élevage, crafts, kamas.$\r$\n$\r$\nElle s'installe pour toi seul et se met à jour toute seule. Elle ne modifie pas le jeu.$\r$\n$\r$\nOutil de fan, non affilié à Ankama."
!define MUI_FINISHPAGE_RUN "$INSTDIR\LaBesace.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Ouvrir La Besace"
!define MUI_FINISHPAGE_SHOWREADME ""
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Mettre un raccourci sur le bureau"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION Bureau
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Function Bureau
  CreateShortcut "$DESKTOP\La Besace.lnk" "$INSTDIR\LaBesace.exe"
FunctionEnd

; L'app ouverte garde son programme verrouillé : on demande de la fermer.
!macro Fermer un
Function ${un}Fermer
  boucle:
  ${If} ${FileExists} "$INSTDIR\LaBesace.exe"
    ClearErrors
    FileOpen $0 "$INSTDIR\LaBesace.exe" a
    ${If} ${Errors}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "La Besace est ouverte. Ferme sa fenêtre, puis clique sur Réessayer." /SD IDCANCEL IDRETRY boucle
      Abort
    ${EndIf}
    FileClose $0
  ${EndIf}
FunctionEnd
!macroend
!insertmacro Fermer ""
!insertmacro Fermer "un."

Section
  SetOutPath "$INSTDIR"
  Call Fermer
  File "/oname=LaBesace.exe" "${EXE}"
  File "..\LISEZMOI.txt"
  WriteUninstaller "$INSTDIR\Desinstaller.exe"
  CreateShortcut "$SMPROGRAMS\La Besace.lnk" "$INSTDIR\LaBesace.exe"
  WriteRegStr HKCU "Software\LaBesace" "Dossier" "$INSTDIR"
  !define U "Software\Microsoft\Windows\CurrentVersion\Uninstall\LaBesace"
  WriteRegStr HKCU "${U}" "DisplayName" "La Besace"
  WriteRegStr HKCU "${U}" "DisplayIcon" "$INSTDIR\LaBesace.exe"
  WriteRegStr HKCU "${U}" "Publisher" "KH0G4FTW"
  WriteRegStr HKCU "${U}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${U}" "UninstallString" '"$INSTDIR\Desinstaller.exe"'
  WriteRegStr HKCU "${U}" "QuietUninstallString" '"$INSTDIR\Desinstaller.exe" /S'
  WriteRegDWORD HKCU "${U}" "NoModify" 1
  WriteRegDWORD HKCU "${U}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Call un.Fermer
  Delete "$INSTDIR\LaBesace.exe"
  Delete "$INSTDIR\LaBesace.exe.ancien"
  Delete "$INSTDIR\LaBesace.exe.nouveau"
  Delete "$INSTDIR\diagnostic.png"
  Delete "$INSTDIR\LISEZMOI.txt"
  Delete "$INSTDIR\Desinstaller.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\La Besace.lnk"
  Delete "$DESKTOP\La Besace.lnk"
  DeleteRegKey HKCU "${U}"
  DeleteRegKey HKCU "Software\LaBesace"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Supprimer aussi ta sauvegarde (personnages, équipements, quêtes, notes) ?" /SD IDNO IDNO fin
  RMDir /r "$APPDATA\LaBesace"
  fin:
SectionEnd
