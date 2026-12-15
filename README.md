# Conformer

[Open the molecular job desk](https://joecampdb.github.io/conformer-job-desk/)

Conformer ranks U.S. molecular modeling, computational biophysics, protein design and structural bioinformatics openings at industry employers for early-career applicants. Within the same fit tier and personal match score, the higher employer-published U.S. base salary floor ranks first. Monthly rates are annualized for comparison and displayed in their original period. Roles without comparable pay are still listed. Each role links to its employer and includes qualifications and a suggested work sample. The public desk assumes an MS-level starting point. Check the actual degree, experience, location and work authorization requirements for each role.

## Using the desk

The **MS shortlist** highlights reviewed roles with an attainable degree route and relevant scientific work for a structural bioinformatics MS. Each posting names the remaining experience requirements. Use **All career tracks** to filter by Discovery informatics, Computer-aided drug design, AI for drug discovery, or Applications Scientist / GTM. Roles can appear in more than one track. Copy the filtered URL to share that view. **Build application batch** uses the current selection.

Choose **Short forms** to find applications whose form length was checked manually. Save relevant roles, open applications, and mark each one applied after submitting to the employer. Your tracking history stays in this browser.

Open **My fit** to compare roles against your own experience. Paste relevant résumé evidence, list one work sample per line, and optionally select a completed degree. **Save and rank** uses those entries in this browser to compare job requirements, suggest a work sample and flag missing evidence. **Clear saved profile** restores the general ranking. The comparison runs on the device and the résumé text and projects stay out of the shared site and repository.

**Autofill** contains an optional Chrome/Edge extension. Download the ZIP, extract it, open the extensions page, enable Developer mode, and choose **Load unpacked**. Save your own answers and preview the supported fields on an employer’s form.

**Find related roles** searches public Greenhouse boards for U.S. computational biology, ML, data science, software engineering and scientific applications titles. This opt-in search includes adjacent industry roles outside the ranked desk. Select a family, search by title, employer or location, then review the matches and check the jobs you want. You can also add Greenhouse employer board URLs for the current session. Listings are deduplicated within each employer’s requisition and title. An employer link can still redirect or require a manual step.

**Build application batch** groups selected openings by fit tier. In the helper, choose **Use selected batch**, select **One shared PDF**, and review the checked employers. **Fill and submit selected forms** uses one click to prepare each checked Greenhouse form and submit it if the contact, answers and attachment pass validation. The browser may ask for host access on first use. The helper records employer confirmations and holds uncertain submissions for review. The separate prepare/review flow and per-role PDFs remain available. Other portals and employer certifications require individual handling. Résumés and voluntary answers stay off the public desk.

## Data and refresh

Connected industry employers publish listings through Greenhouse or Ashby. The refresh reads the public board lists, filters for the U.S. and relevant scientific work, and reconciles jobs using their employer IDs. A failed feed retains its previous data. The [snapshot](docs/data/boards.json) includes each board’s observation date and complete set of active IDs. A successful empty board clears its previous roles.

Individually researched roles have dated requirements. [Manual-posting checks](docs/data/manual.json) report whether an employer page shows the role and an application action, confirms a closure, or needs someone to check the portal. An unchanged JavaScript shell or a login screen has insufficient evidence of availability. Confirm terms and application status on the employer’s own page.

The owner’s local Codex task is scheduled every other day at 9:00 a.m. America/New_York. It needs the owner’s Codex runtime, network, and GitHub login to execute. GitHub Pages publishes changes to `main` from the `docs/` directory. Each public data update has a commit and a timestamp in the [refresh summary](docs/data/refresh.json). You can also refresh the connected feeds directly in your browser.

## Run or fork

Use Node.js 22+ for the updater. Run these commands from the repository root.

```sh
node --test test/*.test.mjs
node scripts/refresh.mjs
python -m http.server 8000 --directory docs
```

Open `http://localhost:8000`. Refreshing uses public listings and requires no API keys. For branch-based Pages in a fork, select **Deploy from a branch**, **main** and **/docs**. Change the README link to the new Pages address. Commit refreshed files under `docs/data/` to update the site.

For a fully GitHub-hosted scheduler in your own fork, copy [the example](examples/github-actions-refresh.yml) to `.github/workflows/refresh.yml`, enable Actions, select **GitHub Actions** as the Pages source, and run **Refresh openings and publish** once. It checks the elapsed UTC calendar days since the last success and refreshes every other day, including across month boundaries. A manual dispatch forces a refresh.
