import pg from 'pg';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { EventEmitter } from 'node:events';

// PostgreSQL Connection
const { Pool } = pg;
const pool = new Pool({
  user: 'user1',
  host: 'localhost',
  database: 'dev_journal',
  password: 'dev',
  port: 5432,
});

// READLINE: used to ask questions on cli tool
const rl = readline.createInterface({ input, output });

// Event Emitter: signals to the user when a new entry has been added
const emitter = new EventEmitter();
emitter.on('entry-added', (date) => {
  console.log(`Entry saved for ${date}`);
});

// ADD Command:
async function addEntry() {
  try {
    const title = await rl.question("Title: ");
    const body = await rl.question("Body: ");
    const tagsInput = await rl.question("Tags (comma-separated): ");
    const tags = tagsInput.split(',').map(tag => tag.trim()).filter(tag => tag.length > 0);

    // pool.query sends a query to the PostgreSQL database using a connection from the pool. 
    // $1, $2, $3 are parameterized placeholders to safely insert values, preventing SQL injection replaced with [title, body, tags] 
    const res = await pool.query(
      'INSERT INTO user_entries (title, body, tags) VALUES ($1, $2, $3) RETURNING entry_date',
      [title, body, tags]
    );

    emitter.emit('entry-added', res.rows[0].entry_date);
  } catch (error) {
    console.error("Error adding entry:", error.message);
  }
}

// EDIT Command
async function editEntry() {
  try {
    const id = await rl.question("Enter ID of the entry to edit: ");
    const res = await pool.query("SELECT * FROM user_entries WHERE id = $1", [id]);
    
    if (res.rows.length === 0) {
      console.log("Entry not found.");
      return;
    }
    
    const entry = res.rows[0];
    const newTitleInput = await rl.question(`New title (current: ${entry.title}): `);
    const newTitle = newTitleInput.trim() || entry.title;
    
    const newBodyInput = await rl.question(`New body (current: ${entry.body}): `);
    const newBody = newBodyInput.trim() || entry.body;
    
    const currentTags = Array.isArray(entry.tags) ? entry.tags.join(', ') : '';
    const newTagsInput = await rl.question(`New tags (comma-separated) (current: ${currentTags}): `);
    // This line cleans and parses the input, or falls back to the original tags if the user presses Enter
    const newTags = newTagsInput.trim() ? 
      newTagsInput.split(',').map(tag => tag.trim()).filter(tag => tag.length > 0) : 
      entry.tags;
    
    await pool.query(
      "UPDATE user_entries SET title = $1, body = $2, tags = $3 WHERE id = $4",
      [newTitle, newBody, newTags, id]
    );
    console.log("Entry updated.");
  } catch (error) {
    console.error("Edit failed:", error.message);
  }
}

// DELETE command
async function deleteEntry() {
  try {
    const id = await rl.question("Enter ID of the entry to delete: ");
    
    // First, show the entry to be deleted
    const entryRes = await pool.query("SELECT * FROM user_entries WHERE id = $1", [id]);
    if (entryRes.rows.length === 0) {
      console.log("Entry not found.");
      return;
    }
    
    const entry = entryRes.rows[0];
    console.log(`\nEntry to delete:`);
    console.log(`Title: ${entry.title}`);
    console.log(`Body: ${entry.body}`);
    console.log(`Tags: ${Array.isArray(entry.tags) ? entry.tags.join(', ') : ''}`);
    console.log(`Date: ${entry.entry_date}\n`);
    
    const confirmInput = await rl.question("Are you sure you want to delete this entry? This cannot be undone (yes/no): ");
    const confirm = confirmInput.trim();
    
    if (confirm.toLowerCase() === "yes") {
      const res = await pool.query("DELETE FROM user_entries WHERE id = $1", [id]);
      if (res.rowCount === 0) {
        console.log("Entry not found.");
      } else {
        console.log("Entry deleted.");
      }
    } else {
      console.log("Delete cancelled.");
    }
  } catch (error) {
    console.error("Delete failed:", error.message);
  }
}

// ARCHIVE Command
async function archiveEntry() {
  try {
    const id = await rl.question("Enter ID of the entry to archive: ");
    const res = await pool.query("UPDATE user_entries SET archived = true WHERE id = $1 RETURNING *", [id]);
    if (res.rowCount === 0) {
      console.log("Entry not found.");
    } else {
      console.log(`Entry archived: ${res.rows[0].title}`);
    }
  } catch (error) {
    console.error("Archive failed:", error.message);
  }
}

// SEARCH Command
async function searchEntries(args) {
  try {
    let query = 'SELECT * FROM user_entries WHERE 1=1'; // WHERE 1=1 is a common trick to make it easy to append additional AND conditions.
    const values = [];
    let paramIndex = 1;

    // Default: only show non-archived entries unless --archived flag is present
    if (!args.includes('--archived')) {
      query += ` AND (archived IS NULL OR archived = false)`;
    }

    if (args.includes('--keyword')) {
      const keywordIndex = args.indexOf('--keyword');
      if (keywordIndex + 1 < args.length) {
        const val = args[keywordIndex + 1];
        query += ` AND (title ILIKE $${paramIndex} OR body ILIKE $${paramIndex})`;
        values.push(`%${val}%`);
        paramIndex++;
      }
    }

    if (args.includes('--tag')) {
      const tagIndex = args.indexOf('--tag');
      if (tagIndex + 1 < args.length) {
        const val = args[tagIndex + 1];
        query += ` AND $${paramIndex} = ANY(tags)`;
        values.push(val);
        paramIndex++;
      }
    }

    if (args.includes('--date')) {
      const dateIndex = args.indexOf('--date');
      if (dateIndex + 1 < args.length) {
        const val = args[dateIndex + 1];
        query += ` AND entry_date::date = $${paramIndex}::date`;
        values.push(val);
        paramIndex++;
      }
    }

    if (args.includes('--from') && args.includes('--to')) {
      const fromIndex = args.indexOf('--from');
      const toIndex = args.indexOf('--to');
      if (fromIndex + 1 < args.length && toIndex + 1 < args.length) {
        const fromDate = args[fromIndex + 1];
        const toDate = args[toIndex + 1];
        query += ` AND entry_date::date BETWEEN $${paramIndex}::date AND $${paramIndex + 1}::date`;
        values.push(fromDate, toDate);
        paramIndex += 2;
      }
    }

    const res = await pool.query(query + ' ORDER BY entry_date DESC', values);

    if (res.rows.length === 0) {
      console.log('No entries found.');
    } else {
      console.log(`Found ${res.rows.length} entries:\n`);
      for (const row of res.rows) {
        const archivedStatus = row.archived ? ' [ARCHIVED]' : '';
        const tags = Array.isArray(row.tags) ? row.tags.join(', ') : '';
        console.log(`[${row.id}] [${row.entry_date}] ${row.title}${archivedStatus}`);
        console.log(row.body);
        console.log('Tags:', tags);
        console.log('---');
      }
    }
  } catch (error) {
    console.error('Search failed:', error.message);
  }
}

// LIST Command
async function listEntries(args) {
  try {
    let query = 'SELECT * FROM user_entries';
    
    // Default: only show non-archived entries unless --archived flag is present
    if (!args.includes('--archived')) {
      query += ' WHERE (archived IS NULL OR archived = false)';
    }
    
    query += ' ORDER BY entry_date DESC';

    // To allow users to limit the number of results returned by the SQL query using the --limit flag (e.g. --limit 10).    
    if (args.includes('--limit')) {
      const limitIndex = args.indexOf('--limit');
      if (limitIndex + 1 < args.length) {
        const limit = parseInt(args[limitIndex + 1]);
        if (!isNaN(limit) && limit > 0) {
          query += ` LIMIT ${limit}`;
        }
      }
    }

    const res = await pool.query(query);
    
    if (res.rows.length === 0) {
      console.log('No entries found.');
    } else {
      console.log(`Showing ${res.rows.length} entries:\n`);
      for (const row of res.rows) {
        const archivedStatus = row.archived ? ' [ARCHIVED]' : '';
        const tags = Array.isArray(row.tags) ? row.tags.join(', ') : '';
        console.log(`[${row.id}] [${row.entry_date}] ${row.title}${archivedStatus}`);
        console.log(row.body);
        console.log('Tags:', tags);
        console.log('---');
      }
    }
  } catch (error) {
    console.error('Listing failed:', error.message);
  }
}

// Main CLI Function
async function runCLI() {
  try {
    const args = process.argv.slice(2);
    const command = args[0];

    switch (command) {
      case 'add':
        await addEntry();
        break;
      case 'edit':
        await editEntry();
        break;
      case 'delete':
        await deleteEntry();
        break;
      case 'archive':
        await archiveEntry();
        break;
      case 'search':
        await searchEntries(args.slice(1));
        break;
      case 'list':
        await listEntries(args.slice(1));
        break;


      default:
        console.log('Unknown command. Available commands: add, edit, delete, archive, search, list');
    }
  } catch (error) {
    console.error('Error:', error);
  } finally {
    rl.close();
    await pool.end();
  }
}

// Run the CLI
runCLI();