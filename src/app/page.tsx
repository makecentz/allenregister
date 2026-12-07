import Image from "next/image";
import Link from "next/link";
import { SiteFrame } from "@/components/site-frame";
import { CAMP_ARTWORK } from "@/lib/camp-artwork";

const library = "https://alnimages.artcentercanvas.com/library/";

const pathways = [
  { title: "Classes", detail: "For youth, teens, and adults.", href: "/classes", image: `${library}system/27W-ADT-0002_632_2_95896.jpeg` },
  { title: "Summer Camp", detail: "Creative weeks made for kids.", href: "/camp", image: CAMP_ARTWORK },
  { title: "Events", detail: "Performances, exhibits, and more.", href: "/events", image: `${library}system/27W-5-0035_665_1_08039.jpeg` },
  { title: "Shop", detail: "Supplies and Allens Lane goods.", href: "/shop", image: `${library}ALAC-sweatshirtfv_1.png` },
  { title: "Membership", detail: "Join and support Allens Lane.", href: "/memberships", image: `${library}system_MCAT_2.jpg` },
  { title: "Instructors", detail: "Meet the artists who teach here.", href: "/instructors", image: `${library}system/27W-ADT-0005_636_2_01612.jpeg` },
] as const;

export default function Home() {
  return <SiteFrame>
    <main><section className="hero"><div className="hero-copy"><p className="eyebrow">Allens Lane Art Center</p><h1>Make room for creativity.</h1><p>Discover classes, summer camp, performances, and community arts experiences—all in one place.</p><div className="hero-actions"><Link className="button button-primary" href="/classes">Explore classes</Link><Link className="button button-secondary" href="/events">See events</Link></div></div><div className="hero-art" aria-hidden="true"><span>ART<br />LIVES<br />HERE</span></div></section><section className="pathways"><p className="eyebrow">Choose your experience</p><h2>Find your way into the arts.</h2><div className="pathway-grid">{pathways.map(({ title, detail, href, image }) => <Link className="pathway-tile" href={href} key={title}><Image alt="" fill sizes="(max-width: 700px) 100vw, (max-width: 1000px) 50vw, 33vw" src={image} /><span className="pathway-tile-copy"><strong>{title}</strong><span>{detail}</span><span className="pathway-tile-cta" aria-hidden="true">Explore →</span></span></Link>)}</div></section></main>
  </SiteFrame>;
}
