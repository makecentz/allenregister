import Image from "next/image";
import { PrintButton } from "@/components/print-button";

export function ReportPrintControls() {
  return (
    <div className="report-print-controls no-print">
      <label>
        Paper orientation{" "}
        <select defaultValue="portrait">
          <option value="portrait">Portrait</option>
          <option value="landscape">Landscape</option>
        </select>
      </label>
      <PrintButton label="Print / Save PDF" />
    </div>
  );
}

export function ReportPrintHeader({
  title,
  details,
}: {
  title: string;
  details?: string;
}) {
  return (
    <div className="report-print-header">
      <Image
        src="/allens-lane-art-center-logo.png"
        alt=""
        width={475}
        height={295}
        unoptimized
        loading="eager"
      />
      <div>
        <strong>Allens Lane Art Center</strong>
        <div>601 W Allens Lane · Philadelphia, PA 19119</div>
        <div>tara@allenslane.org</div>
        <h1>{title}</h1>
        {details && <p>{details}</p>}
      </div>
    </div>
  );
}
