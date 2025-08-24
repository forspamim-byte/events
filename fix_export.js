const fs = require('fs');

let content = fs.readFileSync('frontend/build/index.html', 'utf8');

// Fix the exportSingleEvent function
const newExportFunction = `
        // Export single event to calendar
        function exportSingleEvent(eventId) {
            console.log('Exporting event with ID:', eventId);
            
            if (!currentData || !currentData.events) {
                alert('No events data available');
                return;
            }

            const event = currentData.events.find(e => e.id === eventId);
            if (!event) {
                console.error('Event not found:', eventId);
                console.log('Available events:', currentData.events.map(e => e.id));
                alert('Event not found: ' + eventId);
                return;
            }

            try {
                const icsContent = generateICS([event]);
                downloadICS(icsContent, \`gdansk-event-\${event.title.replace(/[^a-zA-Z0-9]/g, '-')}.ics\`);
            } catch (error) {
                console.error('Error generating ICS:', error);
                alert('Error generating calendar file: ' + error.message);
            }
        }`;

// Replace the export function
content = content.replace(
    /function exportSingleEvent\(eventId\) {[^}]+}[^}]+}/,
    newExportFunction
);

// Fix the event card generation
content = content.replace(
    /onclick="exportSingleEvent\('\${event\.id\}'\)"/g,
    'onclick="exportSingleEvent(\`\${event.id}\`)"'
);

fs.writeFileSync('frontend/build/index.html', content);
console.log('Fixed export function');
