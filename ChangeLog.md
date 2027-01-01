# v2.1.0

- Option to append to latest session rather than always having to make a new session
- Added high-pass metric filter
- Keep checkboxes bound to their labels when wrapping the rollers or domains
- Tightened the roller focus for MALICE and BIAS metrics

# v2.0.0

- Use 'metric' instead of 'mode'

# v2.0.0-beta3

- Added a 'Clear Filters' button
- Added npm building
- More details in histogram summary
- Remove correlated domains from the list if it starts growing too large

# v2.0.0-beta2

- Added Variance Estimate of Net Oppositional Misfortune (VENOM) and Bilateral Inenquity Attribution Score (BIAS)
- Mode is now a dropdown since we now have five modes including raw roll mode.

# v2.0.0-beta1

- Histogram now uses imported chart.js library for more betters.

# v2.0.0-alpha9

- Histogram now launched using @Icosahedrics in journal text.

# v2.0.0-alpha7

- session dropdown works
- embedded flat-checks broken out in histogram
- spite/malice switch active

# v2.0.0-alpha6

- reskin metrics to Stochastic Polyhedral Indicidence of Trauma Estimate (SPITE) and Malevolant Adversarial Luck-Incurred Consequence Estimate (MALICE)
- get rid of type checkboxes
- move histogram roll capture/metric calculation to constructor from prepare
- add a current roll count and max spite descriptor below histogram

# v2.0.0-alpha5

- Fix capture of DC for toolbelt save rolls
- exclude id-based domains from display

# v2.0.0-alpha4

- Hook up initial crappy histogram - only partial functioning on filter checkboxes

# v2.0.0-alpha3

- Intercept chat flush, scan for new d20 rolls, then ask to record them as a new session if some are found before proceeding with flush

# v2.0.0-alpha2

- Handle multi-GM gracefully
- Add roller list to session text summary

# v2.0.0-alpha1

- Dump live logging and switch over to scan of chat log
- Record sessions into journal
- Add Polyhedral Spite Metric and Stochastic Malice Index calculations
- Record actor IDs for player-controlled actors, allowing them to be filtered just like domains

# v0.15.0

- get rid of the stupid static variables in Histogram

# v0.14.3

- Only autostart sessions when more than one user is active

# v0.14.2

- Autostart sessions

# v0.14.0

- Add versus mode to show rolls vs targets rather than by roller

# v0.13.1

- Fix toolbelt parse error

# v0.13.0

- Better tooltips
- Don't show active session

# v0.12.0

- Filter domain lists to only show domains that apply post-filter

# v0.11.1

- Update all users in migrate, not just gm

# v0.11.0

- Changed name to pf2e-d20-domains

# v0.10.0

- Add CSS
- Add domain checkboxes

# v0.9.0

- Add tooltip to degree-of-success
- Capture the selectors of rolls

# v0.8.2

- Don't game erase on unlock
- needed the gHistogram global after all

# v0.8.1

- Don't require GM to view stats
- Turn off spurious logs
- Make sure found logger has rolls
- More complete erase

# v0.8.0

- Add transfer dialog to move logs to a different user
- Reduce the use of statics in Histogram state
- Non-logging users can view stats

# v0.7.0

- Display dice results using dynamic bar chart

# v0.6.0

- Histogram display of test data

# v0.5.0

- Capture Recall Knowledge rolls from pf2e-hud and pf2e-workbench BAM

# v0.4.0

- Rework logs to be friendly to filtering
- Add timeline button
- Capture devise a stratagem and flat rolls

# v0.3.0

- Added data eraser
- Record start/stop time for sessions

# v0.2.0

- Hooked up UI elements to control logging and sessions

# v0.1.0

- Initial implementation
