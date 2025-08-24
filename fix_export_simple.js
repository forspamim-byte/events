const fs = require('fs');

let content = fs.readFileSync('frontend/build/index.html', 'utf8');

// Fix only the event ID issue in the button
content = content.replace(
    /onclick="exportSingleEvent\('\$\{event\.id\}'\)"/g,
    'onclick="exportSingleEvent(`${event.id}`)"'
);

// Add debugging to the export function
content = content.replace(
    'function exportSingleEvent(eventId) {',
    `function exportSingleEvent(eventId) {
            console.log('Attempting to export event:', eventId);
            console.log('Current data:', currentData);`
);

fs.writeFileSync('frontend/build/index.html', content);
console.log('Applied simple export fix');
