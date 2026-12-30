# Changelog

Add notes under Unreleased as you work. `npm run release` turns them into the
release notes.

## [Unreleased]

## [2.0.0] - 2026-12-30

### Added
- **Complete & archive** button on project pages. It shows each step, waits for
  Lytho to confirm it, and stops before archiving if something isn't finished.
- **Copy for Smartsheet** button on project pages.
- My jobs: shows only your own jobs on the timesheet, and loads the whole list
  without clicking Show Remaining.
- Quick time entry: click a timesheet cell, type the hours and press Enter. It is
  off until you switch it on.
- Campaign importer for Smartsheet, with tracker rows and the Teams message.
- A settings page for your name, your jobs, your team and the Smartsheet API
  token, with export and import.
- Every feature can be switched on or off in the popup.
- The toolkit keeps a log of its own errors. If something goes wrong, click
  **Download log** in the popup and send the file.

### Changed
- New name, icon and look.
- To open several projects, select them in a list and click the button that
  appears in the corner. It is no longer in the popup.
- These features replace the Lytho Tampermonkey scripts. Turn those off.

### Removed
- Expand Timesheet. My jobs loads the whole list by itself.
