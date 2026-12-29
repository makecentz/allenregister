import Image from "next/image";

// Logo and contact line at the top of each printed camp sheet.
export function SheetBrand({ title }: { title: string }) {
  return (
    <div className="roster-sheet-brand">
      <Image alt="Allens Lane Art Center" height={295} loading="eager" src="/allens-lane-art-center-logo.png" unoptimized width={475} />
      <div>
        <strong>Allens Lane Art Center</strong>
        <span>601 W Allens Lane · Philadelphia, PA 19119</span>
        <span>tara@allenslane.org</span>
      </div>
      <span className="roster-sheet-year">{title}</span>
    </div>
  );
}
