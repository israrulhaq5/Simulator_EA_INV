# HMI ONLY UNIVERSAL — Google Drive Asset Inventory

**Drive root:** [HMI ONLY UNIVERSAL](https://drive.google.com/drive/folders/1r-CvPqwyAu1KYj6YlwCEVwRRkK98sZ2n)  
**Purpose:** Native Haiwell HMI files and supporting deliverables. This Drive folder is not the HMI Edge source repository.

## Current layout

- [HMI AIO](https://drive.google.com/drive/folders/1i1Ehn33x26MEYwXpIVMeeyYkoqbwBuIf)
  - Original HMI AIO.hwdev retained in place.
  - Runtime and TempRuntime preserved, including .hwrun, temporary project copy, runtime databases, fonts, sound, user data and attachments.
  - [Deliverables / 01_WebDisplay_URLDisplay](https://drive.google.com/drive/folders/1CnyxK7a_9WSEVgY_4N7meHNuY98r7kKH) contains URLDisplay source, original source, patch, HTML export/test fixture, automated tests, test results, README and project baseline.
  - [02_Legacy_PI_ReadOnly_WebView](https://drive.google.com/drive/folders/1SulDqe9C1nIHsjO8zim8yTAyUYiiZ-iv) is historical Pi .152 WebView deployment material. It is not the current Windows .189 HMI Edge deployment procedure.
  - sessions and logs retained; logs were inspected, not deleted.
- [Taimoor Fan Gujrat - HMI Project](https://drive.google.com/drive/folders/1erVJPlea7QE4z-mBJT95OnQ-jlF94_oq)
  - Inner [Project Files](https://drive.google.com/drive/folders/1Swz0HBsosULFPyU-cDENZI2f7k-Ei7PH) folder renamed from the duplicated typoed folder name.
  - Original Taimoor Fan Gurat V4.hwdev and inverter variable CSV retained; the chat-link-only README.txt was moved to the scratch archive.
- PV-DG FRESH PROGRAM is currently empty and has been retained as a project placeholder.
- [99_Archive - Scratch Files](https://drive.google.com/drive/folders/1wFCP5j82TvnlqGrpCO2brcq9PZsBS11U) contains:
  - Root-level 161-byte generic test.html, which duplicates the same test fixture retained in the HMI runtime attachment folder.
  - A 58-byte README.txt that contained only a ChatGPT conversation URL.
- [Fonts/99_Archive - Verified Duplicate Font Package](https://drive.google.com/drive/folders/1M-N9swSxDW-wvSR7LNRg3P6t2CS4vkdn) contains the older duplicate font ZIP archive. It was not deleted.

## HMI AIO native project — current Drive metadata snapshot (2026-12-02 15:09 PKT)

The owner-controlled [HMI AIO project folder](https://drive.google.com/drive/folders/1i1Ehn33x26MEYwXpIVMeeyYkoqbwBuIf) was re-listed on 2026-12-02. These are metadata observations only; the proprietary binary contents were not changed.

| Artifact | Drive item | Size | Last modified (PKT) | Notes |
|---|---|---:|---|---|
| HMI AIO.hwdev | [Open](https://drive.google.com/file/d/1QwLnmXfqwIs5muqs8KIPWkh_xta3QMlu/view) | 12,905,472 bytes | 2026-12-02 14:29 | Native project file |
| Runtime/HMI AIO.hwrun | [Open](https://drive.google.com/file/d/1sKpRL15GQnpro-LgUjQBupES9Ga-R6ui/view) | 15,490,048 bytes | 2026-12-02 14:29 | Runtime artifact present; not independently validated as a successful compile |
| TempRuntime/HMI AIO.hwdev | [Open](https://drive.google.com/file/d/1f2yjGGhptHcNUBGbgcRXgZyvIpdRdd7G/view) | 13,643,776 bytes | 2026-12-02 14:27 | Temporary project copy |

The .hwdev and .hwrun files are proprietary opaque binaries in the available environment. File metadata and existence do not prove compiler success, correct native variable binding, panel download or live runtime acceptance. Obtain the Haiwell compiler result/log or screenshot from the owner. Never overwrite, delete, rename or regenerate these files from the HMI Edge coding lane.

The owner-side EDGE_TEST.TestValue probe is a separate confirmed runtime read and local JSON-construction test. It does not establish the final production tag map.

The companion [PROJECT-BASELINE.md](https://docs.google.com/document/d/1DrNccOpt2kixPPyC4Z2X7F0gqJq3P8s3w/edit) from 2026-12-01 records the observed starting shell (Main_display, Web Display object and temporary variable table), states that permanent variable mapping and native compile/download/runtime acceptance were not yet completed, and records the Haiwell warning `LAN access password is empty`. Re-verify the current native project state with the owner; do not infer that warning has been corrected from the later binary modification timestamps.
## Cleanup performed — metadata moves/renames only

1. Moved the loose root test.html into 99_Archive - Scratch Files; the runtime attachment copy and newer WebDisplay test fixture remain in place.
2. Moved the chat-link-only README.txt from the Taimoor project folder into the same archive; actual project files were not changed.
3. Compared both font ZIPs by extracting them and hashing each contained TTF. arial.ttf, monbaiti.ttf and times.ttf are byte-identical; the older ZIP archive was moved to the verified-duplicate archive. The extracted runtime font folders and current archive remain untouched.
4. Renamed the typoed HMI PROJECT FIIXING outer folder to Taimoor Fan Gujrat - HMI Project and its nested duplicate-name folder to Project Files.
5. Renamed 02_PI_ReadOnly_WebView to 02_Legacy_PI_ReadOnly_WebView so the old .152 Pi procedure cannot be mistaken for the current Windows .189 deployment.

## Preservation rules

- Do not overwrite, delete or edit the original HMI AIO.hwdev.
- Do not delete or replace Runtime, TempRuntime, runtime .db/.history files, fonts, sessions or logs as part of general cleanup.
- Do not treat the URLDisplay deliverable as the Python HMI Edge application.
- HMI Edge source is in [GitHub — Simulator_EA_INV / hmi-edge](https://github.com/israrulhaq5/Simulator_EA_INV/tree/orange-pi/sqlite/hmi-edge).
- Native Haiwell Script Tasks and the separate native historian remain in [PV-DG-Haiwell-HMI-only](https://github.com/israrulhaq5/PV-DG-Haiwell-HMI-only).
