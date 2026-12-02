## Introduction

This article sums up everything I did personally on the TSAL, when I was working in a Formula Student team (EPSA, Centrale Lyon). This TSAL was designed for the rules of FSG 2023. I don't guarantee that this **TSAL model will be rule compliant**, and everything needs to be well understood by your team in order to pass scrutineering.
This guide is more about what the key components of the TSAL are and how they work.

*Update (December 2026): the article now describes the exact V2.0 that was sent to production on 2024-10-12. Three things changed since the first version of this post, they are listed further down in "What changed in V2.0". Every schematic picture below is generated from the KiCad file itself, click on one to open it full size. The files are not a `.rar` anymore, they live on GitHub: [Eymeric65/tsal](https://github.com/Eymeric65/tsal).*

## Card overview

We will now go in detail through each component of the TSAL. The TSAL is composed of a green light and a red light. Each light is ruled by a set of conditions and design principles on how they need to light. Our card and the following article are written with the positive logic convention: logic 0 is 0 V.

### Green light main rules

The green light needs to be turned on when every power relay in the car is opened:

-   Precharge
-   AIR negative pole
-   AIR positive pole
-   and less than 50 V are detected on the AIRs in the TSAC, on the vehicle side.

<figure>
  <img src="../docs/article/TSAC-enclosure.webp" alt="Relays inside the TSAC: precharge, AIR+ and AIR-" loading="lazy" />
  <figcaption>Enclosure of the Tractive System Accumulator Container</figcaption>
</figure>

The schematic above represents the classical relay distribution inside the TSAC.

### Red light main rules

The red light needs to flash whenever the voltage on the poles of the DC-link capacitor is above 60 V DC (other value for AC).

### Green light latching

This set of rules is the trickiest, I will largely justify this point.

The TSAL guarantees the security of the vehicle. In this sense it needs to cover any failure, because one can be electrocuted if the TSAL misleads somebody into thinking that the vehicle is safe! For this aim two seemingly complex rules are written, EV4.10.13 and EV4.10.14. I will explain how to implement them and why they are here.

Without the latching mechanism, as an example we will break each component one at a time and see if we can notice a problem thanks to the TSAL.

-   Red light voltage detect signal is always below 60 V: the TSAL is off when green goes off. We can detect the failure.
-   Red light voltage detect signal is always over 60 V: the TSAL is flashing orange and green at startup. We can detect the failure.
-   One AIR signal is always opened: **we cannot detect this failure!**
-   One AIR signal is always closed: the TSAL green is off at start. We can detect the failure.
-   The green voltage detect signal is always below 60 V: **we cannot detect this failure!**
-   The green voltage detect signal is always over 60 V: the TSAL green is off at start. We can detect the failure.

Following the list up here, at startup we already cannot detect two cases out of the 6 breakouts. We want to be sure that the TSAL won't show green if there is still voltage outside of the TSAC. This case can become dangerous if chained with another issue, so we need to detect this state. The only way to decide whether the AIR is opened or the cable is just not connected is to compare the AIR state with whether or not we want it to be closed.

To do this we need to have the intentional state of the AIRs coming to the TSAL. Since the intentional states are SCS compliant, we can detect if they are shorted to ground, to supply or open circuit. Thanks to this we erase any connectivity issue with them. (We need to have this feature on the VCU.)

#### Relay intentional fault truth table

The following table translates the latching rule into an actual truth table that enables us to detect whether or not a relay output is faulty (following the intentional state). The relays are normally opened, so sending 12 V will close them.

| Relay | Int | SCS Output | Int\_Logic | Rel\_Logic | Commentary |
| --- | --- | --- | --- | --- | --- |
| Closed | 12V | 0 | 1 | 0 | No issue |
| **Opened** | **12V** | **1** | **1** | **1** | **Faulty** |
| Closed | 0V | 0 | 0 | 0 | the intentional state of the used (auxiliary) contact is opened |
| Opened | 0V | 0 | 0 | 1 | No issue |

*SCS truth table, relays fault detection*

#### Voltage detection intentional fault truth table

The same goes for detecting if the voltage detection is faulty. If the intentional relay state leading to a voltage detection differs from the actual reading of our voltage detection, it means there is a fault in our detection.

The intentional relay state leading to a voltage detection is set to logic 1 when:

-   Intentional AIR 1 is closed (12 V input)
-   Intentional AIR 2 is closed (12 V input)

The following table translates the latching rule into an actual truth table that enables us to detect whether or not our voltage detection system is faulty. Our voltage detection mechanism sends logic 1 when no voltage is detected (VoltageAir\_Logic).

| VoltageAIR | IntDetect | VoltageAir\_Logic | SCS | Commentary |
| --- | --- | --- | --- | --- |
| 50 V | 1 | 0 | 0 | No issue |
| 50 V | 0 | 0 | 0 | No intentional voltage |
| **0 V** | **1** | **1** | **1** | **Faulty** |
| 0 V | 0 | 1 | 0 | No issue |

*SCS truth table, voltage fault detection*

If you want to play with these two tables instead of reading them, they are clickable at the bottom of the page.

## Card breakdown

Now we will go through every system and explain its behavior. A small warning before diving in: the notes you will see in the schematic (in French, some with question marks) are mine from the time I was designing it. I left them, they show what I was not sure about.

### Power supply

<!-- figure:power -->
<figure class="tsal-fig" id="fig-power">
  <a href="/lab/tsal/docs/article/blocks/power-full.webp"><img src="../docs/article/blocks/power.webp" alt="Power supply: 12 V in, 5 V for the logic" loading="lazy" /></a>
  <figcaption>Power supply: 12 V in, 5 V for the logic · <a href="/lab/tsal/docs/article/blocks/power-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=power">Open in the lab ▶</a></figcaption>
</figure>

The card is powered with the 12 V of the low voltage system. A small DC/DC converter (TSR 2-2450) gives the 5 V for all the logic.

### Non SCS signal input

<!-- figure:relay-inputs -->
<figure class="tsal-fig" id="fig-relay-inputs">
  <a href="/lab/tsal/docs/article/blocks/relay-inputs-full.webp"><img src="../docs/article/blocks/relay-inputs.webp" alt="Relay inputs (non SCS) and their LEDs" loading="lazy" /></a>
  <figcaption>Relay inputs (non SCS) and their LEDs · <a href="/lab/tsal/docs/article/blocks/relay-inputs-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=relay-inputs">Open in the lab ▶</a></figcaption>
</figure>

This system detects the state of each secondary relay contact. We send 5 V to one end of the relay contact through a resistor, and if it is pulled down it means that the relay is closed. 5 V means relay opened and 0 V means relay closed. An LED is implemented in a way that when the relay is closed the LED lights up.

### SCS signal input

<!-- figure:intentional-input -->
<figure class="tsal-fig" id="fig-intentional-input">
  <a href="/lab/tsal/docs/article/blocks/intentional-input-full.webp"><img src="../docs/article/blocks/intentional-input.webp" alt="Intentional inputs from the VCU, the DC-link connector, and the pull-downs" loading="lazy" /></a>
  <figcaption>Intentional inputs from the VCU, the DC-link connector, and the pull-downs · <a href="/lab/tsal/docs/article/blocks/intentional-input-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=intentional-input">Open in the lab ▶</a></figcaption>
</figure>

<!-- figure:input-buffer -->
<figure class="tsal-fig" id="fig-input-buffer">
  <a href="/lab/tsal/docs/article/blocks/input-buffer-full.webp"><img src="../docs/article/blocks/input-buffer.webp" alt="Input buffers" loading="lazy" /></a>
  <figcaption>Input buffers · <a href="/lab/tsal/docs/article/blocks/input-buffer-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=input-buffer">Open in the lab ▶</a></figcaption>
</figure>

The rules state that all the other inputs of the card need to be SCS rule compliant. The explanation of this section will be pretty quick because this [implementation of SCS signal](/en/chauquest/fs-scs-how-to-detect-open-circuit-in-analog-signal/) has already been detailed in another article.

-   Pull down to detect open circuit.
-   Add a buffer to the signal to get back a low impedance signal.
-   Detect if the signal lies between 0.75 V and 4.25 V.

<!-- figure:scs-compliance -->
<figure class="tsal-fig" id="fig-scs-compliance">
  <a href="/lab/tsal/docs/article/blocks/scs-compliance-full.webp"><img src="../docs/article/blocks/scs-compliance.webp" alt="SCS window (0.75 V to 4.25 V) and DC-link detection, with R39, R41 and R42 of V2.0" loading="lazy" /></a>
  <figcaption>SCS window (0.75 V to 4.25 V) and DC-link detection, with R39, R41 and R42 of V2.0 · <a href="/lab/tsal/docs/article/blocks/scs-compliance-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=scs-compliance">Open in the lab ▶</a></figcaption>
</figure>

This is also the block where the DC-link signal is read for the red light, and where V2.0 changed the most (see *What changed in V2.0* below).

### Red light mechanism

<!-- figure:red-light -->
<figure class="tsal-fig" id="fig-red-light">
  <a href="/lab/tsal/docs/article/blocks/red-light-full.webp"><img src="../docs/article/blocks/red-light.webp" alt="Red light: NE555 flashing and NMOS driver" loading="lazy" /></a>
  <figcaption>Red light: NE555 flashing and NMOS driver · <a href="/lab/tsal/docs/article/blocks/red-light-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=red-light">Open in the lab ▶</a></figcaption>
</figure>

The red light lighting mechanism needs to be totally separated from the green light mechanism. This contraption is based on an NE555 for timing. We trigger an NMOS to directly power drive the red light.

### Green light mechanism

The rules state that the green light should have a latching mechanism. This mechanism makes the green light more complex to design. In the next section, I will break down every part of the green light.

#### Green light lighting condition and fault condition

<!-- figure:logic -->
<figure class="tsal-fig" id="fig-logic">
  <a href="/lab/tsal/docs/article/blocks/logic-full.webp"><img src="../docs/article/blocks/logic.webp" alt="Lighting condition and fault detection logic" loading="lazy" /></a>
  <figcaption>Lighting condition and fault detection logic · <a href="/lab/tsal/docs/article/blocks/logic-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=logic">Open in the lab ▶</a></figcaption>
</figure>

The green light condition is just an AND between all 4 inputs. An LED is implemented in a way that it lights up when the condition is valid.

The fault detection is in the same block, I will explain each part of it:

-   One part detects if a relay signal is different from its intentional relay state (cf. SCS truth table, relays fault detection).
-   Another part detects if the AIR voltage detection is at fault (cf. SCS truth table, voltage fault detection).
-   Then a global NOR is made between the 4 different systems (3 relays and the voltage detection). It needs to be a NOR because a logic 1 means no error (cf. the latching falling edge mechanism).
-   When no SCS fault is detected, SCS compliance is high, so we AND it after the signal inversion.

An LED is implemented in a way that it lights up when an error is detected (NOR output at 0 V or SCS compliance at 0).

#### Latching init mechanism

<!-- figure:latch-init -->
<figure class="tsal-fig" id="fig-latch-init">
  <a href="/lab/tsal/docs/article/blocks/latch-init-full.webp"><img src="../docs/article/blocks/latch-init.webp" alt="D-latch init mechanism" loading="lazy" /></a>
  <figcaption>D-latch init mechanism · <a href="/lab/tsal/docs/article/blocks/latch-init-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=latch-init">Open in the lab ▶</a></figcaption>
</figure>

<!-- figure:latch -->
<figure class="tsal-fig" id="fig-latch">
  <a href="/lab/tsal/docs/article/blocks/latch-full.webp"><img src="../docs/article/blocks/latch.webp" alt="Discharge at init (Q3, Q4)" loading="lazy" /></a>
  <figcaption>Discharge at init (Q3, Q4) · <a href="/lab/tsal/docs/article/blocks/latch-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=latch">Open in the lab ▶</a></figcaption>
</figure>

The latching and the D-latch init mechanism are designed in a way that the latching can be reset only thanks to an LV power cycle. The system is based on a standard automotive D-latch (SN74HCS72-Q1).

The following time table shows how PRE, CLR, INT (output) and Int del (INT trigger) work:

<figure>
  <img src="../docs/article/Latch_init_mechanism.webp" alt="Timing of PRE, CLR, INT and Int del at power-up and on a fault" loading="lazy" />
  <figcaption>PRE, CLR, INT and Int del at power-up, then on a fault</figcaption>
</figure>

#### Intentional fault delay

The Formula Student rules state that we can have a delay between the fault and its detection (to counteract the misreading of an error). We have also implemented an init security that forces the system to latch when the system is faulty at start. PRE is low during all the init phase, which forces C21 to charge even if Int\_Log is already in the fault state (LOW) at start.

<!-- figure:delay -->
<figure class="tsal-fig" id="fig-delay">
  <a href="/lab/tsal/docs/article/blocks/delay-full.webp"><img src="../docs/article/blocks/delay.webp" alt="Fault delay (about 300 ms, set with the trimmer)" loading="lazy" /></a>
  <figcaption>Fault delay (about 300 ms, set with the trimmer) · <a href="/lab/tsal/docs/article/blocks/delay-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=delay">Open in the lab ▶</a></figcaption>
</figure>

This system delays "Int log" by a value that we can choose with the variable resistor (around 300 ms). An LED is implemented in a way that it lights up when INT is low (system triggered).

#### Green light LED driver

<!-- figure:green-driver -->
<figure class="tsal-fig" id="fig-green-driver">
  <a href="/lab/tsal/docs/article/blocks/green-driver-full.webp"><img src="../docs/article/blocks/green-driver.webp" alt="Green light driver (push-pull)" loading="lazy" /></a>
  <figcaption>Green light driver (push-pull) · <a href="/lab/tsal/docs/article/blocks/green-driver-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=green-driver">Open in the lab ▶</a></figcaption>
</figure>

A comparison is done between the latching result and the lighting condition to drive a MOSFET.

### LED indicator sum up

<!-- figure:leds -->
<figure class="tsal-fig" id="fig-leds">
  <a href="/lab/tsal/docs/article/blocks/leds-full.webp"><img src="../docs/article/blocks/leds.webp" alt="Diagnostic LEDs and the D-latch (DL1)" loading="lazy" /></a>
  <figcaption>Diagnostic LEDs and the D-latch (DL1) · <a href="/lab/tsal/docs/article/blocks/leds-full.webp">Open full size ▶</a> · <a href="/lab/tsal/lab/sim/?lang=en#block=leds">Open in the lab ▶</a></figcaption>
</figure>

I will sum up each LED indicator with its respective lighting condition:

-   **INT LED**: lights up when the system is latched down due to an error
-   **Light\_cond LED**: lights up when the relays are in a configuration that indicates safe operation (without latching, the TSAL lights up green)
-   **Int\_log LED**: lights up when an SCS or relay configuration error is detected (just before latching down)
-   **Relays LED**: lights up when the relay is closed
-   **Intentional relays LED**: lights up when the relay should be closed
-   **VoltageAIR LED**: lights up when the voltage is under 60 V
-   **DC-Link LED**: lights up when the voltage is above 60 V (equivalent of the TSAL red flashing)

## What changed in V2.0

The first version of this post described the V2.0 as I first drew it. Three things changed before the last production, and I prefer to show them than to pretend the first one was right:

1.  **A pull-up was missing on the DC-link detection.** The two comparators that check the DC-link signal have open collector outputs, and I forgot the pull-up resistor. R39 (10k) is now there. Without it the output just floats when the comparators release it.
2.  **Red light threshold.** The DC-link signal is now compared to **2.5 V** instead of 0.75 V before it enables the flashing (R41 and R42, a 12k / 12k divider on the 5 V).
3.  **Op-amp pinout.** During a library cleanup, the single op-amp (U2, SC-70-5) ended up with its supply and output pins swapped on the PCB. A set of Gerbers was generated with this mistake in June 2024. **If you have an older copy of these files, check pin 2 (GND), pin 4 (output) and pin 5 (+5 V) of U2 before ordering anything.**

## Simulate the card

The card now has its own lab: **[open the TSAL lab](/lab/tsal/lab/sim/?lang=en)**. You can open or close every relay, send the intentional states like the VCU would, cut or short any wire, and watch the green and red lights react. Every schematic figure above also has a link that opens the lab on its block.

The lab is made of two parts:

-   The logic (the gates, the SCS windows, the D-latch, the global behavior of the TSAL) is written in JavaScript and runs in real time. It follows the schematic gate by gate, and the two truth tables above are part of its tests.
-   The analog parts (the fault delay, the latch init at power-up, the discharge by Q3 and Q4 at power-off, and the 555 of the red light) run in ngspice, directly in your browser. The models are the ones of my [kicad-sim-lib](https://github.com/Eymeric65/kicad-sim-lib), written from the datasheets.

Of course, simulating the card a long time after its production showed me a few things. I keep them here, like the V2.0 mistakes above:

1.  **A fault already present at power-up is not latched** (with the trimmer around 300 ms). The init forces C21 to charge while PRE is low, but PRE goes back high after 0.45 s, when C21 is only at about 2 V. If Int\_log is already low at this moment, C21 never reaches the trimmer voltage, Int\_del never goes high, and the D-latch never sees the falling edge it needs. It only works if the trimmer is set under about 2 V (a delay above about 0.77 s). Same story for a fault that appears before C21 first passes the trimmer voltage, about 1 s after power-up.
2.  **The red light has almost no margin on the 555 RESET pin.** R39 (10k) and R15 (2k) put the RESET pin at 0.83 V each time the 555 discharges. The LM555 datasheet gives a reset threshold of 0.5 V typical, but up to 1 V: with an unlucky part, the red light never flashes.
3.  **The SCS window is 0.64 V to 4.36 V, not 0.75 V to 4.25 V.** It is what the 12k / 82k dividers give. Nothing dangerous, but the values written above are the ones I aimed for, not the ones on the board.

These are simulation results, I didn't measure them on a real card. If you build it, check these three points on the real thing!

## Card routing breakdown

The routing is pretty standard. The card is 58 x 58 mm, 2 layers, with components on both sides (capacitors and resistors on the other side only).

<!-- figure:pcb -->
<figure class="tsal-fig" id="fig-pcb">
  <a href="/lab/tsal/docs/article/blocks/pcb.webp"><img src="../docs/article/blocks/pcb.webp" alt="Both copper layers: top in red, bottom in blue (mostly the ground pour)" loading="lazy" /></a>
  <figcaption>Both copper layers: top in red, bottom in blue (mostly the ground pour) · <a href="/lab/tsal/docs/article/blocks/pcb.webp">Open full size ▶</a></figcaption>
</figure>

<figure>
  <img src="../docs/TSAL-topdown.jpg" alt="Top view of the TSAL V2.0 board" loading="lazy" />
  <figcaption>Top view of the V2.0 board</figcaption>
</figure>

## Get the files

Everything is on GitHub: **[Eymeric65/tsal](https://github.com/Eymeric65/tsal)**. You will find:

-   the KiCad project (schematic on one A3 sheet, PCB), symbols and footprints embedded so it opens without my libraries;
-   the Gerber and drill files generated on 2024-10-12, the ones sent to production;
-   a picture of the full schematic, to read it without KiCad.

There is no bill of materials anymore. The one I gave before was exported before the three resistors above were added, so I preferred to remove it than to give a wrong one. Export it again from KiCad, it takes one click.

## Disclaimer

These files are the exact state that was sent to the manufacturer, but I don't have a test report of this exact version. The files are given "as is", I may have done mistakes in the making (the V2.0 section above proves it ^^).

If you want to produce this exact card, please keep my logo on it. It isn't related to my former FS team, it just means that I made it ^^.

Thanks to the EPSA team!
