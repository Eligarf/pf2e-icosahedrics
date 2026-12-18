[![License](https://img.shields.io/github/license/eligarf/pf2e-icosahedrics?label=License)](LICENSE)
[![Latest Version](https://img.shields.io/github/v/release/eligarf/pf2e-icosahedrics?display_name=tag&sort=semver&label=Latest%20Version)](https://github.com/eligarf/pf2e-icosahedrics/releases/latest)
![Foundry Version](https://img.shields.io/endpoint?url=https://foundryshields.com/version?url=https%3A%2F%2Fraw.github.com%2Feligarf%2Fpf2e-icosahedrics%2Fmain%2Fmodule.json)

![Latest Downloads](https://img.shields.io/github/downloads/eligarf/pf2e-icosahedrics/latest/total?color=blue&label=latest%20downloads)
![Forge Installs](https://img.shields.io/badge/dynamic/json?label=Forge%20Installs&query=package.installs&suffix=%25&url=https%3A%2F%2Fforge-vtt.com%2Fapi%2Fbazaar%2Fpackage%2Fpf2e-pf2e-icosahedrics&colorB=4aa94a)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/rule671908)

# PF2e Icosahedrics

Now, inspired by real science, you can have the empirical correlations for your d20 rolls to finally justify your suspicions about these little orbs of hate! This module records PF2e d20 rolls (including domains, action type, DC, target, etc.), allowing you to drill down into specific domains when showing the histogram of recorded results, where both Polyhedral Spite Metric (PSM) and Stochastic Malice Index (SMI) modes are available to unmask the malevolence beneath the "randomness". (\*Analyses not guaranteed to contain actual science)

## Why would you write a piece of statistical nonsense like this?

This is self-therapy for an extended run of bad luck with my characters; either I get proof of the conspiracy against me, or I make the problem go away by shining the _Spotlight of Truth_ upon the baleful spheroids and they start behaving with a more uniform distribution. There are other dice loggers out there that I could use, but they don't validate my feelings.

## But as a GM, I have to build mystery by obfuscating feedback and impairing player agency - my rolls must remain secret for all time!

Well, don't use this then; like it or not, the HTML already contains the data even though it isn't visible to the player. The module doesn't update its accessible roll data until after a session ends, but the GM roll data will be in the database at that time, and is necessary for SMI. It is presented in a histogram rather than a timeline if that eases your mind.

## How it works

A journal entry (by default called 'PF2e Icosahedrics') is automatically added to track all the d20 roll data, with each session getting its own page. The data is tracked in flags within those pages, so the text of the page itself is a very high-level summary. The journal entry and page title names can be renamed as you choose without affecting module behavior, and you have complete freedom to edit the text since the data is in the flags - you can even delete session pages if you choose. A scan is triggered by using the journal entry `Toggle Controls` menu on the title bar and selecting `Scan Chat Messages for d20 Rolls`. It will check its data to see the timestamp of the last message it had previously scanned and scan the chat log, ignoring any data it had previously scanned. It knows how to grab both *PF2e Toolbelt* and *PF2e Utility Buttons* d20 rolls in addition to the normal data stored in the PF2e roll cards.

**Under Construction**: Recorded session data can be viewed as a histogram by selecting `Icosahedrics Histogram` on the `Toggle Controls` menu.
