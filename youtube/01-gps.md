# Video 01: How your phone's GPS actually knows where you are

Status: draft script, fact-checked 2026-12-11. Nothing published.

---

## 1. Title options

1. Your Phone Doesn't Measure Distance. It Measures Time. (54 chars)
2. Why GPS Would Break Without Einstein (36 chars)
3. How GPS Really Works (It's All About Clocks) (44 chars)

**Recommended:** #2, "Why GPS Would Break Without Einstein". It is the clearest curiosity gap, it is short enough to read on a phone, and the video pays it off in full (sections 4 and 5).

---

## 2. Thumbnail

- **Big text (3 words):** "EINSTEIN FIXED GPS"
- **Image idea:** A phone map with its blue location dot sliding off the edge of the map, a satellite above it, and a cracked pocket watch in the corner.

---

## 3. Narration script

Narration: 1,781 words, about 11 min 50 s at ~150 words per minute. Timestamps are estimates calculated at that pace.

### [00:00] Cold open

Right now your phone probably knows where you are to within a few meters. Here's the strange part: it never measures a distance. It measures time. And if the engineers behind GPS had ignored Albert Einstein, the dot on your map would drift by about ten kilometers every single day.

[VISUAL: Close-up of a phone map with the blue dot pulsing. Freeze, then the dot starts sliding across the city. On-screen text: "~10 km per day".]

So how does a slab of glass in your pocket turn time into a location? And why does a theory about space and gravity have to be built into the system? Let's take it one step at a time.

[VISUAL: Title card. Slow zoom out from the phone, past the clouds, to a ring of satellites around Earth.]

### [00:36] A clock in the sky, not a map

Start with what's up there. The US Global Positioning System is a constellation of a little over thirty working satellites, about 20,200 kilometers above the ground. Each one goes around the Earth twice a day. They're arranged in six orbital planes, so wherever you stand, several of them are above the horizon.

[VISUAL: Animated globe with six tilted orbit rings and satellites moving along them. Label: "~20,200 km up, 2 orbits per day".]

Each satellite does something that sounds almost too simple. It keeps extremely precise time with atomic clocks on board, and it keeps broadcasting two things: what time it is by its clock, and where it is right now.

[VISUAL: One satellite sends out repeating pulses. Each pulse carries a tag: "My time: 12:00:00.000000000 / My position: x, y, z".]

Your phone doesn't send anything back. GPS is one-way. The satellites shout into the void, and any receiver that's listening can use the signal. That's why it works with no data plan in the middle of the ocean, and why the satellites have no idea who is using them.

[VISUAL: Arrows pointing only downward from satellites to a phone, a ship and a car. A crossed-out arrow pointing upward.]

### [01:31] Turning time into distance

So how does a timestamp become a location? Radio signals travel at the speed of light, which is just under 300,000 kilometers per second. If your phone knows when a signal left the satellite and when it arrived, the gap tells it how far the signal traveled.

[VISUAL: A pulse traveling from satellite to phone with a stopwatch running. Formula on screen: distance = speed of light x travel time.]

You already do a rough version of this during a thunderstorm. You see the lightning, count the seconds until the thunder arrives, and since you know roughly how fast sound travels, you can tell how far away the strike was. GPS does the same thing with radio waves instead of sound. The difference is that light is nearly a million times faster than sound, so instead of counting seconds, the receiver has to count tiny fractions of a second.

[VISUAL: Lightning over a field, a person counting on their fingers, then the sound wave expanding. Cut to the same idea with a radio pulse and a much faster stopwatch.]

From a satellite straight overhead, that trip takes about 67 thousandths of a second. That's a short time, and it means the timing has to be very precise. In one billionth of a second, one nanosecond, light travels about 30 centimeters. Get the time wrong by a millionth of a second and your distance is off by about 300 meters.

[VISUAL: Ruler graphic. "1 nanosecond = ~30 cm". Then "1 microsecond = ~300 m", with a pin jumping across a stadium.]

Keep that conversion in mind, because it explains everything that follows.

### [02:50] Spheres, not triangles

Now the geometry. People often call this "triangulation", but it doesn't measure angles. It's trilateration, which means finding a point from distances.

[VISUAL: The word "triangulation" crossed out and replaced with "trilateration".]

One distance tells your phone it's somewhere on the surface of a giant imaginary sphere centered on that satellite. A second satellite gives a second sphere, and where two spheres meet you get a circle. A third sphere cuts that circle down to two points. One of them is usually far out in space or moving impossibly fast, so the receiver can throw it out.

[VISUAL: 3D animation: one translucent sphere, then two intersecting in a glowing ring, then a third sphere leaving two bright dots. One dot fades out.]

Three satellites, done. Except that's not how it works, and the reason is your phone's clock.

### [03:31] The fourth satellite: fixing your cheap clock

The satellites carry atomic clocks. Your phone has an ordinary quartz clock, which is fine for showing the time but nowhere near good enough for this. Remember: a millionth of a second of error is hundreds of meters.

[VISUAL: Split screen: a satellite's atomic clock (glowing, steady) vs a small quartz crystal in a phone (jittering).]

The trick is to treat your phone's clock error as one more unknown. You have three unknowns for position, plus one for time. Four unknowns need four measurements, so your phone listens to at least four satellites. Because the same clock error affects every measurement in the same way, the receiver can solve for it along with your position.

[VISUAL: Four equations stacked on screen with x, y, z and "clock error" highlighted. A fourth sphere snaps in and all four meet at one point.]

Here's an everyday way to picture it. Imagine friends standing at known spots around a big park. At an agreed moment, they all shout. You note when each shout reaches you, but your watch is off by some amount you don't know. Every arrival time you write down is off by that same amount. With enough friends, you can work out both where you're standing and how wrong your watch is. Your phone does exactly that with satellites.

[VISUAL: Top-down park map with four friends at marked spots, sound rings spreading toward a listener. The listener's watch shows "?" that resolves to a number as the fourth ring arrives.]

That has a neat side effect. Every time your phone gets a position fix, it also works out the time very accurately, with no atomic clock of its own. GPS isn't only a positioning system. It's one of the most widely used clocks on Earth.

[VISUAL: A phone clock display ticking in sync with a satellite icon. Text: "Position + time".]

### [04:59] Midpoint: the clocks are set wrong on purpose

So far this is geometry plus very good clocks. Here's where it gets strange. Before a GPS satellite is launched, its clock is deliberately tuned to run slightly slow.

[VISUAL: Engineer's bench in a clean room (stock footage), clock display with a tiny adjustment knob turning.]

Not by much. The satellites' timing signals are built around a reference frequency of 10.23 megahertz. Before launch it's set to 10.22999999543 megahertz instead. That's a difference of less than half a part in a billion. Why would anyone carefully mistune the most precise clock they own?

[VISUAL: Big numbers side by side: "10.23 MHz" vs "10.22999999543 MHz". The differing digits glow.]

Because once the clock reaches orbit, time itself runs at a different rate up there. To see why, we need both of Einstein's theories of relativity, and they pull in opposite directions.

[VISUAL: Two portraits of Einstein's equations, labeled "Special relativity" and "General relativity", sliding apart like a tug of war.]

### [05:42] Effect one: speed slows the clock

First, special relativity. A clock that's moving relative to you ticks more slowly than yours. That isn't a quirk of the hardware. It's how time behaves. GPS satellites travel at roughly 14,000 kilometers per hour. At that speed their clocks fall behind clocks on the ground by about 7 microseconds per day.

[VISUAL: Satellite racing along its orbit with a speed readout "~14,000 km/h". A ground clock and an orbit clock start together, and the orbit clock slips behind. Counter: "-7 microseconds/day".]

Seven millionths of a second sounds like nothing. But using our conversion, seven microseconds of light travel is about two kilometers.

[VISUAL: Map with a 2 km scale bar appearing.]

### [06:12] Effect two: weaker gravity speeds the clock up

Second, general relativity. Gravity affects time too: the deeper you are in a gravitational field, the slower your clock runs. We on the surface are deeper in Earth's gravity than a satellite 20,000 kilometers up. So, compared with us, the satellite's clock runs fast, by about 45 microseconds per day.

[VISUAL: Funnel-shaped "gravity well" around Earth. A ground clock sits low in the funnel, the satellite clock high on the rim. The rim clock speeds ahead. Counter: "+45 microseconds/day".]

This effect is larger than the speed effect, and it points the other way.

### [06:37] Adding it up: 38 microseconds a day

Put the two together: plus 45, minus 7. The satellite clocks would gain about 38 microseconds every day compared with clocks on the ground.

[VISUAL: Simple sum on screen: "+45 - 7 = +38 microseconds/day".]

Multiply that by the speed of light and you get about 11 kilometers. That's where the famous number in the intro comes from. Physicists estimate that if this offset were left uncorrected, the errors would grow by something like 10 to 11 kilometers a day, and the system would quickly become useless for navigation.

[VISUAL: The blue dot from the cold open sliding across the map again, now with a running day counter: Day 1, 11 km. Day 2, 22 km.]

To be fair to the engineers, a real system would never get that far. Ground controllers monitor every satellite clock and would see the drift right away. Think of the 11 kilometers as a measure of how big the effect is, not as something that would actually happen. Either way, relativity isn't a footnote here. It's in the design specification.

[VISUAL: Ground control room footage (stock), monitors with clock-offset graphs.]

So that's why the clocks are mistuned before launch: they run slow on the ground so they keep the right time in orbit. On top of that, receivers apply a small extra correction, because the orbits aren't perfect circles. When a satellite is a little closer to Earth it moves faster and sits deeper in gravity, so the clock rate wobbles slightly over each orbit. Skip that correction and range errors can reach around 13 meters.

[VISUAL: Slightly oval orbit (exaggerated). The satellite speeds up near the low point. A small clock icon flickers between faster and slower.]

Every time you open a map app, you're using a device whose design depends on Einstein's theories.

[VISUAL: Hold on the phone map, now steady. Brief text: "Relativity: tested daily, in your pocket".]

### [08:10] The day GPS got ten times better

Even with all that physics working, for years civilians didn't get the system's full accuracy. That was on purpose too.

[VISUAL: Archive-style title card: "Before 2000".]

GPS was built by the US military, and for most of the 1990s the public signal was deliberately degraded with a feature called Selective Availability. It added small errors to the civilian signal so that nobody outside the military could use it for precise targeting.

[VISUAL: A clean signal waveform getting static and jitter added. Label: "Selective Availability".]

On May 1st, 2000, the White House announced it would switch Selective Availability off at midnight. The data shows the change happening just after midnight Eastern time on May 2nd, over about a minute or two. The White House said ordinary users would see their accuracy improve about tenfold, from around a hundred meters to around twenty meters or better.

[VISUAL: Graph of position error over time with a sharp drop at "May 2, 2000". Overlay: "~100 m to ~20 m or better".]

A US government comparison from a single reference station shows how big the change was. With Selective Availability on, 95 percent of position readings fell within 45 meters. Two days later, without it, 95 percent fell within about six meters.

[VISUAL: Two scatter plots side by side, a wide cloud of dots ("45 m") next to a tight cluster ("6.3 m").]

In 2007 the US government decided that its next generation of GPS satellites, GPS III, would be built without the Selective Availability feature at all. A lot of the location-based services we now take for granted grew up after that switch was flipped.

[VISUAL: GPS III satellite render, then a quick montage of map apps, ride-hailing, fitness tracking (generic UI, no brands).]

### [09:33] It's not just GPS anymore

When people say "GPS" today, they usually mean something bigger. GPS is one of several global satellite navigation systems, and modern phones can listen to more than one.

[VISUAL: Globe with four colored constellations fading in one at a time, each labeled.]

Russia runs GLONASS, with a design of 24 satellites in three orbital planes. Europe has Galileo, which began initial services in December 2016 and orbits a little higher than GPS, at around 23,000 kilometers. Its satellites carry two kinds of atomic clock, including a hydrogen maser as the main clock. And China completed its global BeiDou system in July 2020.

[VISUAL: Four cards: "GPS, USA", "GLONASS, Russia", "Galileo, EU, services from Dec 2016", "BeiDou, China, global system completed July 2020".]

They all work on the same principle you just learned: precise clocks, timestamped signals, distances from travel time, and at least four satellites to solve for position and time.

[VISUAL: The four-sphere intersection animation again, with satellites in four different colors.]

Why does your phone want more of them? Think about a city street. Tall buildings block big parts of the sky, and signals bounce off glass and concrete before reaching you. Being able to listen to several constellations means more satellites in view, which gives more measurements and better geometry, especially where the sky is mostly blocked.

[VISUAL: Street-level shot looking up between skyscrapers. Satellites in the visible strip of sky light up. Satellites behind buildings stay dim. A reflected signal bounces off a glass facade.]

Phones also cheat a little, in a good way. Operating systems mix satellite positions with other signals, such as nearby Wi-Fi networks and the phone's own motion sensors, so the blue dot keeps moving when you step indoors. Under open sky, the US government says a typical GPS-enabled smartphone is accurate to within about five meters. Near buildings, bridges and trees it gets worse.

[VISUAL: Person walking from a park into a building. The blue dot's accuracy circle grows slightly as they go inside. Text: "~4.9 m under open sky".]

### [11:08] Closing

So here's the whole story in one breath. Satellites twenty thousand kilometers up keep extraordinarily precise time and broadcast it. Your phone times those signals, turns time into distance, and finds the one point where four spheres meet. And to keep the whole thing from drifting off, engineers have to account for how speed and gravity change the passage of time.

[VISUAL: Quick recap montage: satellite pulse, stopwatch, spheres intersecting, relativity sum, the blue dot settling on a street corner.]

Next time your map app puts you on the right side of the road, that's two of the strangest ideas in physics working quietly in the background.

[VISUAL: Slow pull back from the phone to Earth, then to the satellite ring.]

If you enjoy finding out how everyday technology actually works, subscribe. We take one thing apart, carefully, in every video. Thanks for watching.

[VISUAL: End screen with two suggested-video slots and a subscribe button.]

---

## 4. YouTube description

Your phone never measures distance. It measures time. In this video we unpack how GPS really works: satellites about 20,200 km up broadcasting timestamps from atomic clocks, how your phone turns travel time into distance, why it needs at least four satellites, and why engineers must correct for both special and general relativity. Without those corrections, satellite clocks would gain about 38 microseconds a day compared with clocks on the ground, which is roughly 10 to 11 km of error a day.

We also cover the night in May 2000 when the US switched off Selective Availability and civilian GPS got about ten times more accurate, and how modern phones combine GPS with Galileo, GLONASS and BeiDou.

Every number in this video was checked against primary sources, including gps.gov, NASA, ESA, the White House archive and published physics papers. The full source list is below.

Chapters:
00:00 Your phone measures time, not distance
00:36 A clock in the sky
01:31 Turning time into distance
02:50 Trilateration: spheres, not triangles
03:31 The fourth satellite
04:59 Why the clocks are set wrong on purpose
05:42 Special relativity: speed slows the clock
06:12 General relativity: gravity speeds it up
06:37 38 microseconds a day
08:10 The day GPS got 10x better (May 2000)
09:33 Galileo, GLONASS, BeiDou and your phone
11:08 Recap

Sources: (paste the list from section 6)

**Tags (14):**
GPS, how GPS works, GPS relativity, Einstein GPS, special relativity, general relativity, atomic clock, trilateration, Selective Availability, Galileo satellite, GLONASS, BeiDou, GNSS, science explained

---

## 5. Fact-check table

Every claim below was checked on the date of this draft against the URL shown, which was opened during research.

| # | Claim in script | Status | Source opened |
|---|---|---|---|
| 1 | GPS has "a little over thirty" working satellites | Confirmed. NASA says "over 30 operational satellites". The US Coast Guard status table lists 32 satellites, 3 marked unusable. The gps.gov space page's count of 31 is dated April 2017, so it isn't used. | https://www.nasa.gov/?p=520245 ; https://www.navcen.uscg.gov/gps-constellation |
| 2 | Altitude about 20,200 km; two orbits per day; six orbital planes | Confirmed | https://www.gps.gov/systems/gps/space ; https://www.nasa.gov/?p=520245 |
| 3 | Satellites carry atomic clocks and broadcast their time and position | Confirmed. NASA: "redundant atomic clocks", broadcasts position and time. Navipedia: rubidium and cesium clocks. | https://www.nasa.gov/?p=520245 ; https://gssc.esa.int/navipedia/index.php/GPS_Space_Segment |
| 4 | GPS is one-way; receivers only listen | Confirmed. NASA describes GPS receivers processing "one-way" radio-navigation signals. | https://www.nasa.gov/?p=520245 |
| 5 | Speed of light just under 300,000 km/s | Confirmed: 299,792,458 m/s, exact | https://physics.nist.gov/cuu/Constants/Value/c.html |
| 6 | Signal from overhead takes about 67 ms | Derived: 20,200 km / 299,792 km/s = 0.067 s. Simple arithmetic from claims 2 and 5. | (calculation) |
| 7 | 1 ns of light travel ≈ 30 cm; 1 µs ≈ 300 m | Derived from c (0.2998 m per ns). Ashby (Physics Today) gives the same relation: 1 cm in 0.03 ns. | https://physics.nist.gov/cuu/Constants/Value/c.html ; https://physicstoday.aip.org/features/relativity-and-the-global-positioning-system |
| 7a | Lightning distance by counting seconds until the thunder | Confirmed (NOAA JetStream: about 1 km per 3 s) | https://www.noaa.gov/jetstream/learning-lesson-determining-distance-to-thunderstorm |
| 7b | Light is "nearly a million times faster" than sound | Derived. NOAA gives sound at about 1,200 km/h (~333 m/s), and c / 333 m/s ≈ 900,000. | https://www.noaa.gov/jetstream/learning-lesson-determining-distance-to-thunderstorm ; https://physics.nist.gov/cuu/Constants/Value/c.html |
| 8 | At least four satellites are needed: three for position, one for receiver clock error | Confirmed. Ashby explains four equations for three coordinates plus time. ESA also says at least 4 visible satellites are needed. | https://physicstoday.aip.org/features/relativity-and-the-global-positioning-system ; https://www.esa.int/articles/galileo-begins-serving-the-globe |
| 9 | A GPS fix also gives very accurate time | Confirmed. NASA: position to meter level and "time to the 10-nanosecond level". | https://www.nasa.gov/?p=520245 |
| 10 | Clock reference 10.23 MHz is set to 10.22999999543 MHz before launch | Confirmed (two sources) | https://www.e-education.psu.edu/geog862/node/1714 ; https://gssc.esa.int/navipedia/index.php/Relativistic_Clock_Correction |
| 11 | "Less than half a part in a billion" | Derived. Navipedia gives a fractional offset of about 4.464 x 10^-10, i.e. 0.45 parts per billion. | https://gssc.esa.int/navipedia/index.php/Relativistic_Clock_Correction |
| 12 | Satellite speed roughly 14,000 km/h | Confirmed (Pogge, Ohio State) | https://www.astronomy.ohio-state.edu/pogge.1/Ast162/Unit5/gps |
| 13 | Special relativity: about -7 µs/day | Confirmed (Pogge; Penn State) | https://www.astronomy.ohio-state.edu/pogge.1/Ast162/Unit5/gps ; https://www.e-education.psu.edu/geog862/node/1714 |
| 14 | General relativity: about +45 µs/day | Confirmed (same two sources) | same as 13 |
| 15 | Net: about +38 µs/day | Confirmed by Pogge, Penn State and Navipedia. Ashby gives the net fractional rate 4.4645 x 10^-10, which works out to ~38.6 µs/day. | same as 13 ; https://gssc.esa.int/navipedia/index.php/Relativistic_Clock_Correction ; https://physicstoday.aip.org/features/relativity-and-the-global-positioning-system |
| 16 | Uncorrected, errors would grow about 10 to 11 km per day | Confirmed as a published estimate. Pogge says ~10 km/day. Ashby says "more than 11 km" in one day. The script presents it as an estimate of the effect's size, not a literal outcome, because ground control monitors clocks. | https://www.astronomy.ohio-state.edu/pogge.1/Ast162/Unit5/gps ; https://physicstoday.aip.org/features/relativity-and-the-global-positioning-system |
| 17 | Eccentricity correction applied by receivers; neglecting it causes range errors up to ~13 m | Confirmed (Navipedia, ESA) | https://gssc.esa.int/navipedia/index.php/Relativistic_Clock_Correction |
| 18 | (Removed) Years for special and general relativity were taken off the on-screen labels because they weren't checked against an opened source. | Cut | - |
| 19 | Selective Availability deliberately degraded the civilian signal | Confirmed | https://gps.gov/systems/gps/modernization/sa |
| 20 | Announced May 1, 2000, to be switched off "at midnight tonight" | Confirmed (White House statement) | https://clintonwhitehouse5.archives.gov/WH/New/html/20000501_2.html |
| 21 | Switch-off seen in data just after midnight EDT on May 2, over a minute or two (~04:05 UTC) | Confirmed | https://www.gps.gov/systems/gps/modernization/sa/data |
| 22 | About tenfold improvement; ~100 m to ~20 m or better | Confirmed (White House statement) | https://clintonwhitehouse5.archives.gov/WH/New/html/20000501_2.html |
| 23 | One reference station: 95% within 45 m with SA, about 6 m (6.3 m) without | Confirmed (Erlanger, KY station; May 1 vs May 3 data) | https://www.gps.gov/systems/gps/modernization/sa/data |
| 24 | 2007 decision to build GPS III without SA | Confirmed (September 2007) | https://gps.gov/systems/gps/modernization/sa |
| 25 | GPS was built by the US military; SA used "for most of the 1990s" | Partly confirmed. gps.gov confirms SA's national-security purpose and its end in 2000. "Most of the 1990s" is a safe reading: the system reached full operational capability in 1995 (Space Force) and SA ran until 2000. The exact start date of SA wasn't checked, so the script doesn't give one. | https://gps.gov/systems/gps/modernization/sa ; https://www.spaceforce.mil/News/Article/2166101/gps-celebrates-25th-year-of-operation |
| 26 | "So nobody outside the military could use it for precise targeting" | Softened paraphrase of gps.gov's "national security reasons". Acceptable as plain-language framing, but you could change it to "for national security reasons" for strict accuracy. | https://gps.gov/systems/gps/modernization/sa |
| 27 | GLONASS (Russia): design of 24 satellites, 3 planes | Confirmed (ESA Navipedia). Russia is named as operator in the AP report. | https://gssc.esa.int/navipedia/index.php/GLONASS_Space_Segment ; https://www.manufacturing.net/home/news/21141949/china-completes-navigation-system-to-rival-gps |
| 28 | Galileo initial services began December 2016 | Confirmed (15 Dec 2016, ESA) | https://www.esa.int/articles/galileo-begins-serving-the-globe |
| 29 | Galileo orbits at about 23,000 km (23,222 km) | Confirmed (ESA) | https://www.esa.int/Applications/Satellite_navigation/Galileo/Galileo_system |
| 30 | Galileo satellites carry two clock types, with a passive hydrogen maser as master clock | Confirmed (ESA) | https://www.esa.int/Applications/Satellite_navigation/Galileo/Galileo_s_clocks |
| 31 | China completed global BeiDou (BDS-3) in July 2020 | Confirmed: announced 31 July 2020 (CGTN, Chinese state media; AP via Manufacturing.net) | https://news.cgtn.com/news/2020-07-31/Xi-Jinping-attends-launch-ceremony-for-BeiDou-3-navsat-system-SzqCssidoc/index.html ; https://www.manufacturing.net/home/news/21141949/china-completes-navigation-system-to-rival-gps |
| 32 | Multi-constellation receivers help most in cities where buildings block signals | Confirmed (EUSPA) | https://www.euspa.europa.eu/newsroom-events/news/galileo-putting-smart-smartphones |
| 33 | Multipath (signals bouncing off buildings) and blockage reduce accuracy | Confirmed (gps.gov accuracy factors) | https://www.gps.gov/node/70 |
| 34 | Phone location blends satellite data with Wi-Fi and device sensors | Confirmed for Android's fused location provider ("GPS and Wi-Fi", "multiple sensors"). The script keeps this generic and doesn't make claims about iPhone internals. | https://developers.google.com/location-context/fused-location-provider |
| 35 | GPS smartphones accurate to about 4.9 m (16 ft) under open sky; worse near buildings, bridges, trees | Confirmed (gps.gov) | https://www.gps.gov/node/70 |

### Claims cut or softened during fact-checking

- **"Ten times more accurate" stated as a precise factor:** kept, but attributed to the White House, which used "about" and "an order of magnitude".
- **"The whole map would drift 10 km a day" as a literal outcome:** softened. The script calls it a published estimate of the effect's size and notes that ground control would catch the drift. The 10 to 11 km/day range covers both sources (Pogge ~10 km, Ashby >11 km).
- **Exact current GPS satellite count:** cut. The gps.gov page still shows "31 as of April 2017", and the Coast Guard table changes often, so the script says "a little over thirty".
- **GPS "full operational" date:** not used. NASA says 1993 (initial capability) and Space Force says full operational capability was April 27, 1995, so the script avoids the claim.
- **Exact BeiDou satellite count (55 per AP):** cut. It depends on how satellites are counted, and the only source was a news report.
- **Start date of Selective Availability:** not given, because it wasn't checked.
- **Sagnac effect:** left out to keep the runtime down. It is real (Ashby) but not needed for the story.

---

## 6. Sources

Official and primary
- NASA, "What is GPS?" (SCaN): https://www.nasa.gov/?p=520245
- gps.gov, Space Segment: https://www.gps.gov/systems/gps/space
- gps.gov, GPS Accuracy: https://www.gps.gov/node/70
- gps.gov, Selective Availability: https://gps.gov/systems/gps/modernization/sa
- gps.gov, Selective Availability, Data From the First Week: https://www.gps.gov/systems/gps/modernization/sa/data
- The White House (archived), Statement by the President on GPS, May 1, 2000: https://clintonwhitehouse5.archives.gov/WH/New/html/20000501_2.html
- US Coast Guard Navigation Center, GPS Constellation status: https://www.navcen.uscg.gov/gps-constellation
- US Space Force, "GPS celebrates 25th year of operation": https://www.spaceforce.mil/News/Article/2166101/gps-celebrates-25th-year-of-operation
- NIST, Speed of light in vacuum: https://physics.nist.gov/cuu/Constants/Value/c.html
- NOAA JetStream, Determining distance to a thunderstorm: https://www.noaa.gov/jetstream/learning-lesson-determining-distance-to-thunderstorm
- ESA, Galileo system: https://www.esa.int/Applications/Satellite_navigation/Galileo/Galileo_system
- ESA, Galileo's clocks: https://www.esa.int/Applications/Satellite_navigation/Galileo/Galileo_s_clocks
- ESA, Galileo begins serving the globe: https://www.esa.int/articles/galileo-begins-serving-the-globe
- ESA Navipedia, GPS Space Segment: https://gssc.esa.int/navipedia/index.php/GPS_Space_Segment
- ESA Navipedia, GLONASS Space Segment: https://gssc.esa.int/navipedia/index.php/GLONASS_Space_Segment
- ESA Navipedia, Relativistic Clock Correction: https://gssc.esa.int/navipedia/index.php/Relativistic_Clock_Correction
- EUSPA, Galileo: putting the smart into smartphones: https://www.euspa.europa.eu/newsroom-events/news/galileo-putting-smart-smartphones

University and peer-reviewed / professional
- Neil Ashby, "Relativity and the Global Positioning System", Physics Today, May 2002: https://physicstoday.aip.org/features/relativity-and-the-global-positioning-system
- Richard W. Pogge, Ohio State University, "Real-World Relativity: The GPS Navigation System": https://www.astronomy.ohio-state.edu/pogge.1/Ast162/Unit5/gps
- Penn State GEOG 862, "The Satellite Clock": https://www.e-education.psu.edu/geog862/node/1714

Other
- Google Developers, Fused Location Provider API: https://developers.google.com/location-context/fused-location-provider
- CGTN, "Xi Jinping attends launch ceremony for BeiDou-3 navsat system" (Chinese state media), 31 July 2020: https://news.cgtn.com/news/2020-07-31/Xi-Jinping-attends-launch-ceremony-for-BeiDou-3-navsat-system-SzqCssidoc/index.html
- AP via Manufacturing.net, "China Completes Navigation System to Rival GPS": https://www.manufacturing.net/home/news/21141949/china-completes-navigation-system-to-rival-gps
