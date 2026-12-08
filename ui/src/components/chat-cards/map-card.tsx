import type { MapComponent } from "@/lib/chat-types";
import styles from "./cards.module.css";

const mapWidth = 616;
const mapHeight = 348;
const stopRadius = 18;

const tracts = [
  { path: "M40 30 L190 18 L210 120 L80 140 Z", need: 0.06 },
  { path: "M190 18 L340 10 L360 110 L210 120 Z", need: 0.14 },
  { path: "M340 10 L520 24 L540 130 L360 110 Z", need: 0.06 },
  { path: "M80 140 L210 120 L230 230 L60 250 Z", need: 0.32 },
  { path: "M210 120 L360 110 L380 220 L230 230 Z", need: 0.48 },
  { path: "M360 110 L540 130 L560 240 L380 220 Z", need: 0.14 },
  { path: "M60 250 L230 230 L250 340 L50 345 Z", need: 0.22 },
  { path: "M230 230 L380 220 L400 335 L250 340 Z", need: 0.4 },
  { path: "M380 220 L560 240 L580 345 L400 335 Z", need: 0.06 },
];

/**
 * Shows the stops on a simple drawn area. The shape is a sketch, not a
 * real map, and darker shapes stand for more need. Screen readers get
 * the stops as a hidden list, because the drawing has no text for them.
 */
export function MapCard({ component }: { component: MapComponent }) {
  return (
    <figure className={styles.card}>
      <svg className={styles.mapArt} viewBox={`0 0 ${mapWidth} ${mapHeight}`} aria-hidden="true" focusable="false">
        {tracts.map((tract) => (
          <path key={tract.path} d={tract.path} className={styles.tract} fillOpacity={tract.need} />
        ))}
        {component.stops.map((stop) => (
          <g key={stop.rank} transform={`translate(${stop.x * mapWidth} ${stop.y * mapHeight})`}>
            <circle r={stopRadius} className={stop.flagged ? styles.stopFlagged : styles.stop} />
            <text className={styles.stopNumber} textAnchor="middle" dominantBaseline="central">
              {stop.rank}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className={styles.caption}>
        {component.title}. Darker tracts need the van more.
      </figcaption>
      <ol className="visually-hidden">
        {component.stops.map((stop) => (
          <li key={stop.rank}>
            Stop {stop.rank}: {stop.label}, tract {stop.tractId}.{stop.flagged ? " A helper flagged this stop." : ""}
          </li>
        ))}
      </ol>
    </figure>
  );
}
