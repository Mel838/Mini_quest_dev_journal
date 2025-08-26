Developer Journal CLI

Commands:
  add                           Add a new journal entry
  edit                          Edit an existing entry by ID
  delete                        Delete an entry by ID
  archive                       Archive an entry by ID
  list [--limit N] [--archived] List entries (default: non-archived only)
  search [options]              Search entries

  Search Options:
  --keyword <text>              Search in title and body
  --tag <tag>                   Search by tag
  --date <YYYY-MM-DD>          Search by specific date
  --from <date> --to <date>     Search date range
  --archived                    Include archived entries

Usage xamples:
  node index.js add 
/* This will prompt you for:
Title
Body content
Tags (comma-separated)*/

  node index.js list --limit 5
// Show only 5 most recent entries

  node index.js search --keyword "bug" --tag "work"
  node index.js search --from 2024-01-01 --to 2024-01-31
  node index.js list --archived


  node index.js edit
  node index.js archive
  node index.js delete
// You'll be prompted for the entry ID, then you can update the title, body, and tags. OR archive OR delete