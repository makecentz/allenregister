import { SiteFrame } from "@/components/site-frame";
import { FeaturedClassCarousel } from "@/components/featured-class-carousel";
import { formatPrice, getPublishedCatalogItems } from "@/lib/catalog";
import Link from "next/link";
import "./featured-classes.css";

export const instant = false;

type Program = "adults" | "youth" | "ceramics";

const programs: { key: Program; label: string }[] = [
  { key: "adults", label: "Adults" },
  { key: "youth", label: "Youth" },
  { key: "ceramics", label: "Ceramics" },
];

const carouselArtwork: Record<string, string> = {
  "canvas-class-680": "/class-carousel/ceramic-open-studio.webp",
  "canvas-class-679": "/class-carousel/ceramics-handbuilding.webp",
  "canvas-class-681": "/class-carousel/figure-drawing.webp",
};

const isYouth = (audience: string) => /youth|teen|kid|child/i.test(audience);
const isCeramics = (medium: string, courseCode?: string | null) =>
  /ceramic|pottery|clay|wheel/i.test(medium) || /-CER-/i.test(courseCode ?? "");

function matchesProgram(
  item: { audience: string; medium: string; courseCode?: string | null },
  program: Program,
) {
  if (program === "ceramics") return isCeramics(item.medium, item.courseCode);
  if (program === "youth") return isYouth(item.audience);
  return /adult/i.test(item.audience);
}

// One color per program. Ceramics wins over audience, so an adult ceramics
// class is the ceramics color.
function programTone(item: {
  audience: string;
  medium: string;
  courseCode?: string | null;
}) {
  if (isCeramics(item.medium, item.courseCode)) return "ceramics";
  if (isYouth(item.audience)) return "youth";
  return "adults";
}

const classes = [
  {
    audience: "Adults",
    title: "Tuesday Morning Pottery: Handbuilding with Function",
    medium: "Ceramics",
    detail: "Tuesdays · 10:00 AM–1:00 PM · 8 sessions",
    price: "$315",
  },
  {
    audience: "Adults",
    title: "Introduction to Wheel Throwing",
    medium: "Ceramics",
    detail: "Tuesdays · 6:30–9:30 PM · 9 sessions",
    price: "$340",
  },
  {
    audience: "All ages",
    title: "Ceramics Open Studio",
    medium: "Ceramics",
    detail: "Tuesdays · 1:00–4:00 PM · 9 sessions",
    price: "$185",
  },
  {
    audience: "Youth",
    title: "After School Studio: Youth Theater",
    medium: "Theater",
    detail: "Tuesdays · 4:00–5:30 PM · 8 sessions",
    price: "$120",
  },
] as const;

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ program?: string }>;
}) {
  const { program: requested } = await searchParams;
  const program = programs.find(
    (option) => option.key === requested?.toLowerCase(),
  )?.key;
  const publishedClasses = await getPublishedCatalogItems("class");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const current = publishedClasses.filter((item) => (item.ends_on ?? item.starts_on ?? today) >= today);
  const featured = current.filter((item) => item.metadata?.featured_class === true);
  const slides = (featured.length ? featured : current.filter((item) => item.metadata?.featured_class !== false).slice(0, 3))
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      image: item.image_path || carouselArtwork[item.slug] ||
        "https://alnimages.artcentercanvas.com/library/system/27W-ADT-0002_632_2_95896.jpeg",
    }));
  const allItems = publishedClasses.length
    ? publishedClasses.map((item) => {
        const metadata = item.metadata as {
          course_code?: string;
          instructor?: string;
          schedule_text?: string;
          time_text?: string;
          medium?: string;
          member_price_cents?: number;
          materials_fee_cents?: number;
          availability?: string;
        };
        const memberPrice =
          typeof metadata.member_price_cents === "number"
            ? formatPrice(metadata.member_price_cents)
            : null;
        const materials =
          typeof metadata.materials_fee_cents === "number" &&
          metadata.materials_fee_cents > 0
            ? ` + ${formatPrice(metadata.materials_fee_cents)} materials`
            : "";
        return {
          id: item.id,
          slug: item.slug,
          audience: item.audience ?? "All ages",
          title: item.title,
          courseCode: metadata.course_code,
          instructor: metadata.instructor,
          medium: metadata.medium ?? "All Media",
          detail:
            [metadata.schedule_text, metadata.time_text, item.location]
              .filter(Boolean)
              .join(" · ") ||
            item.short_description ||
            "See class details for schedule and location.",
          price: formatPrice(item.price_cents),
          priceCents: item.price_cents,
          memberPrice,
          materials,
          availability: metadata.availability,
        };
      })
    : classes.map((item) => ({
        ...item,
        id: null,
        slug: null,
        priceCents: 0,
        courseCode: null,
        instructor: null,
        memberPrice: null,
        materials: "",
        availability: "open",
      }));
  const items = (
    program
      ? allItems.filter((item) => matchesProgram(item, program))
      : allItems
  ).map((item) => ({ ...item, tone: programTone(item) }));
  return (
    <SiteFrame>
      <main className="catalog-page">
        <div className={`class-page-intro${slides.length ? " has-featured" : ""}`}>
        <section className="catalog-intro">
          <p className="eyebrow">Registration</p>
          <h1>Classes for every maker.</h1>
          <p>
            Find a class that fits your practice, your schedule, and your
            curiosity.
          </p>
        </section>
        {slides.length > 0 && <FeaturedClassCarousel slides={slides} />}
        </div>
        <section className="catalog-tools class-filters" aria-label="Class filters">
          <Link
            aria-current={program ? undefined : "page"}
            className={`filter-pill${program ? "" : " active"}`}
            href="/classes"
          >
            All programs
          </Link>
          {programs.map((option) => (
            <Link
              aria-current={program === option.key ? "page" : undefined}
              className={`filter-pill filter-${option.key}${program === option.key ? " active" : ""}`}
              href={`/classes?program=${option.key}`}
              key={option.key}
            >
              {option.label}
            </Link>
          ))}
        </section>
        {items.length === 0 ? (
          <p className="class-empty">
            No {programs.find((option) => option.key === program)?.label.toLowerCase()}{" "}
            classes are open right now. <Link href="/classes">See all programs</Link>.
          </p>
        ) : null}
        <section className="class-list" aria-label="Available classes">
          {items.map((item) => (
            <article className="class-card" key={item.id ?? item.title}>
              <div className={`class-art ${item.tone}`} aria-hidden="true">
                {item.audience}
              </div>
              <div className="class-card-copy">
                <p className="eyebrow">
                  {item.medium} · {item.audience}
                </p>
                <h2>
                  {item.slug ? (
                    <Link href={`/classes/${item.slug}`}>{item.title}</Link>
                  ) : (
                    item.title
                  )}
                </h2>
                {item.courseCode ? (
                  <p className="eyebrow">
                    {item.courseCode}
                    {item.instructor ? ` · ${item.instructor}` : ""}
                  </p>
                ) : null}
                <p>{item.detail}</p>
                <div>
                  <strong>{item.price}</strong>
                  {item.memberPrice ? (
                    <span className="class-member-price">
                      {item.memberPrice} members{item.materials}
                    </span>
                  ) : null}
                  {item.slug ? (
                    <Link
                      className="button button-primary"
                      href={`/classes/${item.slug}`}
                    >
                      {item.availability === "waitlist"
                        ? "Join waitlist"
                        : item.availability === "info"
                          ? "Contact us"
                          : "See more"}
                    </Link>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </section>
      </main>
    </SiteFrame>
  );
}
