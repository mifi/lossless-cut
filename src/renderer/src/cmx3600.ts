export interface EDLEvent {
  eventNumber: string;
  reelNumber: string;
  trackType: string;
  transition: string;
  sourceIn: string;
  sourceOut: string;
  recordIn: string;
  recordOut: string;
  nonDropFrame: boolean;
}

export default function parseCmx3600(edlContent: string) {
  const [firstLine, ...lines] = edlContent.split('\n');
  const events: EDLEvent[] = [];
  let nonDropFrame = false;

  // trim BOM from first line.
  for (const line of [...(firstLine ? [firstLine.trim()] : []), ...lines]) {
    const fcm = /^FCM:\s*(.+)$/i.exec(line.trim());
    if (fcm) {
      nonDropFrame = fcm[1]!.toUpperCase() === 'NON-DROP FRAME';
      continue;
    }

    if (!/^\d+\s+/.test(line)) {
      continue;
    }

    const parts = line.trim().split(/\s+/);
    if (parts.length >= 8) {
      events.push({
        eventNumber: parts[0]!,
        reelNumber: parts[1]!,
        trackType: parts[2]!,
        transition: parts[3]!,
        sourceIn: parts[4]!,
        sourceOut: parts[5]!,
        recordIn: parts[6]!,
        recordOut: parts[7]!,
        nonDropFrame,
      });
    }
  }

  return { events };
}
