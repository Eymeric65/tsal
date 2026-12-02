# TSAL V2.0: Tractive System Active Light for Formula Student

This repository holds the last version of the TSAL board I designed when I was working in a Formula Student team (EPSA, Centrale Lyon). It is the exact state that was sent to the PCB manufacturer in October 2024: KiCad sources and the Gerber files generated from them.

I wrote a full explanation of the design on my blog, [chauquest.com](https://chauquest.com) ("In-depth review of the TSAL: design and explanation"). This repo is the up to date version of the files given at the end of that article.

**Disclaimer:** I don't guarantee that this TSAL will be rule compliant. It was designed for the FSG rules of that time and everything needs to be well understood by your team in order to pass scrutineering. These files are given "as is".

![Top view of the board](docs/TSAL-topdown.jpg)

## What the board does

- **Green light:** on when the AIRs and the precharge relay are opened and the voltage outside of the accumulator is low.
- **Red light:** flashing (555 timer) when the DC-link voltage is detected.
- **Green latching:** the green light is latched off when the state of a relay doesn't match its intentional state, so a broken signal cannot make the car look safe.
- **SCS compliance:** every analog input is checked against a 0.75 V to 4.25 V window (short to ground, short to supply, open circuit).

The board is 58 x 58 mm, 2 layers, with components on both sides. Logic is in 5 V.

## Content

| Folder | Content |
|---|---|
| `kicad/` | KiCad 8 project: schematic (one A3 sheet), PCB and project file. Symbols and footprints are embedded in the files, so it opens without my libraries. |
| `gerbers/` | Gerber and drill files generated on 2024-10-12, the ones sent to production. |
| `docs/schematic.svg` | Picture of the schematic, to read it without KiCad. |
| `docs/explanation/` | Screenshots of each block of the schematic, the same as in the article. |

## Changes since the article

The article describes the first V2.0. Three things changed before the last production:

1. **Pull-up on the DC-link detection.** The two comparators that check the DC-link signal have open collector outputs, I forgot the pull-up resistor (R39, 10k) in the first version.
2. **Red light threshold.** The DC-link signal is now compared to 2.5 V instead of 0.75 V before it enables the flashing (R41 and R42, 12k / 12k divider).
3. **Op-amp pinout.** During a library cleanup the single op-amp (U2, SC-70-5) ended up with its supply and output pins swapped on the PCB. A set of Gerbers was generated with this mistake in June 2024, so if you have an older copy of these files, check pin 2 (GND), pin 4 (output) and pin 5 (+5 V) of U2 before ordering anything.

## What is missing

- There is no bill of materials here. The one from the article was exported before the three resistors above were added, so I preferred to remove it than to give a wrong one. Export it again from KiCad.
- The 3D models of the components are not included, the 3D view of KiCad will be mostly empty.
- `docs/schematic.svg` is drawn by a small script and not by KiCad. The wiring is exact, but some labels overlap. In case of doubt, open the KiCad file.
- There is no test report of this exact version here.

## Thanks

Thanks to the EPSA team!
