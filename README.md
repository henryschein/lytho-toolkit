# Lytho Toolkit

A Chrome and Edge extension that makes Lytho Workflow, and the Smartsheet work that goes with it, quicker.

## Features

Every feature has a checkbox in the toolkit popup. Changes apply right away, unless noted.

**Projects**

| Feature | What it does |
| --- | --- |
| Copy for Smartsheet | A button next to the project status. Copies the project as a row for the Smartsheet tracker, after you check the details |
| Complete & archive | A button next to the project status. Checks off the open tasks, marks the project as Completed and archives it |
| Open selected projects | Select projects in a list, then click the button in the corner to open them all in new tabs |

**Timesheet**

| Feature | What it does |
| --- | --- |
| My jobs | Shows only the jobs you own, the ones with a task of yours, and the ones you always want to see. A switch in the corner shows the rest |
| Load every job | Loads the whole list, so you don't have to click **Show Remaining**. Refresh Lytho after changing this |
| Quick time entry | Click a cell, type hours such as `1.5` and press Enter. Alt+click opens Lytho's own menu. Off until you switch it on |

**Smartsheet**

| Feature | What it does |
| --- | --- |
| Campaign importer | Paste a Lytho multi-channel request to fill in the open campaign sheet. You see every change before it is made |
| Link tracker rows | Adds the job and Lytho links after you paste rows from the importer into the tracker |
| Teams message | Writes the message that tells the team about a new campaign |

### Complete & archive

It works by clicking Lytho's own controls, one at a time, and waits for each change to show. If something can't be finished, such as a proof in review, it stops and says why. It never archives a project that isn't completed.

If Lytho asks to complete the request that the project came from, the toolkit confirms that too.

## Install

**1. Download and unzip**

- Download [lytho-toolkit.zip](https://github.com/henryschein/lytho-toolkit/releases/latest/download/lytho-toolkit.zip).
- Move it somewhere permanent, such as your Documents folder.
- Right-click it and choose **Extract All**, then **Extract**. You get a `lytho-toolkit` folder.

Keep this folder. The extension stops working if you move or delete it.

**2. Open the extensions page**

Copy this into the address bar and press Enter:

```
chrome://extensions/
```

In Edge, use `edge://extensions/`.

**3. Turn on Developer mode**

Make sure the **Developer mode** switch is on:

![Developer mode switch turned on](docs/developer-mode.png)

**4. Load the extension**

- Click **Load unpacked**.
- Choose the `lytho-toolkit` folder you extracted. Don't choose the zip file.

**5. Add your details**

- Click the toolkit icon in the browser toolbar, then **Set your name**.
- Enter your name as it appears in Lytho's Project Owner field. You can also list the jobs you always want on your timesheet.
- To use the campaign importer, add your Smartsheet API token on the same page.
- Click **Save**, then refresh your Lytho and Smartsheet tabs.

> [!IMPORTANT]
> If you use the Lytho scripts in Tampermonkey, turn them off. They do the same things and would run twice.

## Update

The toolkit popup tells you when a new version is available. To install it:

1. Download the [latest zip](https://github.com/henryschein/lytho-toolkit/releases/latest/download/lytho-toolkit.zip) and unzip it.
2. Copy everything inside the new folder into your existing `lytho-toolkit` folder, replacing the old files.
3. Go to `chrome://extensions/` and click the reload icon on Lytho Toolkit.
4. Refresh your Lytho and Smartsheet tabs.

Your settings are kept.

## Your data

- Your details and choices are saved in your browser profile. **Export settings** on the settings page makes a backup, or a copy for another computer.
- The Smartsheet API token stays on your computer. It is sent only to Smartsheet, and isn't part of the exported settings.
- The toolkit doesn't send anything to anyone else. It only asks GitHub whether there is a new version.

## Report a problem

The toolkit keeps a log of its own errors on your computer. Nothing is sent automatically.

1. Click the toolkit icon and choose **Download log** at the bottom.
2. Send the file by email or Teams to the person who gave you the toolkit. Say what you were doing and roughly when.

The log has the time and details of each error, your browser version and which features are on. It is made to leave out project names, sheet content and your token. Don't post it in a GitHub issue, because this repository is public.

If the toolkit stops working right after an update, refresh your Lytho and Smartsheet tabs first.

## Development

Clone the repo and load its root folder with **Load unpacked**. There is no build step and nothing to install. After changing a file, reload the extension and refresh the tab.

```
manifest.json         Which scripts run on which pages
background.js         Smartsheet API requests, opening tabs and the log
features/lytho/       Features for Lytho
  page-bridge.js      Runs in the page itself: loads every job, and looks up projects
  project-buttons.js  Places the buttons next to the project status
  job-rules.js        Decides which jobs are yours
features/smartsheet/  The campaign importer, tracker rows and Teams message
  request.js          Reads a pasted Lytho request
  plan.js             Works out the changes to a campaign sheet
shared/features.js    List of features with a checkbox, and the settings helper
shared/settings.js    A person's details, edited on the options page
shared/tracker.js     Columns of the tracker, dates and email addresses
shared/page.js        Dialogs, messages and copying, with page.css for the look
shared/log.js         Records errors for the log file
shared/ui.css         Look of the popup and options page, from the GEP Component Library
options/              Settings page
popup/                Toolbar popup, built from the feature list
tests/                Tests for the parts that don't need a browser
scripts/              Check and release scripts (need Node.js)
```

This repository is public. Don't commit names, email addresses, job numbers, sheet content or tokens. They belong in the settings.

### Add a feature

1. Add an entry to `FEATURES` in `shared/features.js`. The popup checkbox appears automatically.
2. Create `features/lytho/my-feature.js`:

   ```js
   (() => {
       LythoToolkit.watchFeature('myFeature', enabled => {
           // Called on page load and whenever the checkbox changes.
           // Apply the feature, or undo it.
       });
   })();
   ```

3. Add it to `content_scripts` in `manifest.json`, after the `shared` files.
4. Add a line under **Unreleased** in `CHANGELOG.md`.
5. Run `npm run check`.

For a button on project pages, use `LythoToolkit.addProjectButton()`. Lytho redraws the page all the time, so use `LythoToolkit.page.watchPage()` to put back anything else you add.

To log a problem you catch yourself, call `LythoToolkit.log('error', 'myFeature', 'What failed', error)`. Uncaught errors are logged automatically.

### When Lytho changes

The features find Lytho's controls by their `data-testid`, listed at the top of each file. If a feature stops working after a Lytho update, check those first.

### Publish a release

Commit your work on `main`, then run one of these:

```
npm run release patch   # bug fixes:    2.0.0 -> 2.0.1
npm run release minor   # new features: 2.0.0 -> 2.1.0
npm run release major   # big changes:  2.0.0 -> 3.0.0
```

This updates the version and changelog, then commits, tags and pushes. GitHub Actions builds the zip and publishes it on the [Releases](https://github.com/henryschein/lytho-toolkit/releases) page.

## Credits

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
