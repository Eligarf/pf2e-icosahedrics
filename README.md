[![License](https://img.shields.io/github/license/eligarf/pf2e-icosahedrics?label=License)](LICENSE)
[![Latest Version](https://img.shields.io/github/v/release/eligarf/pf2e-icosahedrics?display_name=tag&sort=semver&label=Latest%20Version)](https://github.com/eligarf/pf2e-icosahedrics/releases/latest)
![Foundry Version](https://img.shields.io/endpoint?url=https://foundryshields.com/version?url=https%3A%2F%2Fraw.github.com%2Feligarf%2Fpf2e-icosahedrics%2Fmain%2Fmodule.json)

![Latest Downloads](https://img.shields.io/github/downloads/eligarf/pf2e-icosahedrics/latest/total?color=blue&label=latest%20downloads)
![Forge Installs](https://img.shields.io/badge/dynamic/json?label=Forge%20Installs&query=package.installs&suffix=%25&url=https%3A%2F%2Fforge-vtt.com%2Fapi%2Fbazaar%2Fpackage%2Fpf2e-pf2e-icosahedrics&colorB=4aa94a)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/rule671908)

# PF2e Icosahedrics

Now, inspired by real science, you can have the empirical correlations for your d20 rolls to finally justify your suspicions about these little orbs of hate! This module records PF2e d20 rolls (including domains, action type, DC, targets, etc.), allowing you to drill down into specific domains when showing the histogram of recorded results, where metrics such as Stochastic Polyhedral Indicidence of Trauma Estimate (SPITE) or Bilateral Inequity Attribution Score (BIAS) are available to unmask the "randomness".

(*Note: analyses not guaranteed to contain actual science*)

# Example of successive filterings on an overall histogram

![Overall Histogram](https://raw.githubusercontent.com/Eligarf/pf2e-icosahedrics/main/assets/overall.png)
![Filtering by Roller](https://raw.githubusercontent.com/Eligarf/pf2e-icosahedrics/main/assets/runner.png)
![Filtering by 'attack' domain](https://raw.githubusercontent.com/Eligarf/pf2e-icosahedrics/main/assets/attack.png)
![Filtering by 'firearms'](https://raw.githubusercontent.com/Eligarf/pf2e-icosahedrics/main/assets/firearms.png)

## Why would you write a piece of statistical nonsense like this?

This is self-therapy for an extended run of bad luck with my characters; either I get proof of the conspiracy against me, or I make the problem go away by shining the _Spotlight of Truth_ upon the baleful spheroids and they start behaving with a more uniform distribution. There are other dice loggers out there that I could use, but they don't validate my feelings.

## But as a GM, I have to build mystery by obfuscating feedback and impairing player agency - my rolls must remain secret for all time!

Well, don't use this then. The module doesn't update any histograms until after a session is captured by the GM, but the DCs and GM roll data will be visible in the histogram at that point.

## How it works

A journal entry (by default called 'PF2e Icosahedrics') is automatically added to track all the d20 roll data, with each session getting its own page. The data is tracked in flags within those pages, so the text of the page itself is a very high-level summary. The journal entry and page title names can be renamed as you choose without affecting module behavior, and you have complete freedom to edit the text since the data is in the flags - you can even delete session pages if you choose. A scan is triggered either by flushing the chat cache or by using the journal entry `Toggle Controls` menu on the title bar and selecting `Scan Chat Messages for d20 Rolls`. It will check its data to see the timestamp of the last message it had previously scanned and scan the chat log, ignoring any data it had previously scanned. It knows how to grab both *PF2e Toolbelt* and *PF2e Utility Buttons* d20 rolls in addition to the normal data stored in the PF2e roll cards.

The newly created session page will have a clickable button that will launch the histogram for that session. Invoking the histogram uses the inline syntax '@Icosahedrics[optional-page-id]{description}', where the page (if specified) must be a session page.
