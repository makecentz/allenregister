import Image from "next/image";
import { SiteFrame } from "@/components/site-frame";
import { formatPrice, getPublishedCatalogItems } from "@/lib/catalog";
import { CartAddButton } from "@/components/cart";

export const instant = false;

const benefits = [
  "Discounts on workshop tuition",
  "Invitations to special events, previews, and artist talks",
  "Priority seating for theater performances and dress rehearsal access",
  "Invitations to participate in student exhibitions, art markets, and the art festival",
  "Quarterly member e-newsletter",
  "10% discount on rentals of our facility",
  "20% discount as a vendor at applicable ALAC events",
];

const fallbackPlans = [
  { name: "The Maker", audience: "Individual", priceCents: 5500, description: "For the individual who chooses artistic experiences for themselves, or who believes in paying it forward for another maker in the community. This individual membership applies to one single adult and lasts one full year from purchase." },
  { name: "The Collective", audience: "Family", priceCents: 9500, description: "For the artistic families who enjoy arts experiences together. A family membership covers two adults and up to five children in a household and lasts for one full calendar year from purchase." },
];

const colors = ["clay", "violet", "green", "red"];

export default async function MembershipsPage() {
  const published = await getPublishedCatalogItems("membership");
  const plans = published.length
    ? published.map((plan) => ({
        id: plan.id,
        name: plan.title,
        audience: plan.audience ?? "Membership",
        priceCents: plan.price_cents,
        description:
          plan.description ??
          plan.short_description ??
          "Support creative experiences in the community.",
        imageUrl: plan.image_path,
      }))
    : fallbackPlans.map((plan) => ({ ...plan, id: null, imageUrl: null }));

  return (
    <SiteFrame>
      <main className="catalog-page">
        <section className="catalog-intro">
          <p className="eyebrow">Membership</p>
          <h1>Become a member at Allens Lane.</h1>
          <p>
            Membership is open to everyone in the community. It helps you take
            greater advantage of everything Allens Lane has to offer while
            building connection and community through the joy of art.
          </p>
        </section>

        <section className="membership-benefits" aria-labelledby="membership-benefits-title">
          <div>
            <p className="eyebrow">Every level includes</p>
            <h2 id="membership-benefits-title">Member benefits</h2>
            <p>
              Each membership is a charitable contribution that strengthens our
              mission to build understanding and unity among Northwest
              Philadelphia communities through accessible and transformative
              artistic experiences.
            </p>
          </div>
          <ul>
            {benefits.map((benefit) => (
              <li key={benefit}>{benefit}</li>
            ))}
          </ul>
        </section>

        <section className="membership-grid" aria-label="Membership levels">
          {plans.map((plan, index) => (
            <article className="membership-card" key={plan.name}>
              <div className={`membership-image ${colors[index % colors.length]}`}>
                {plan.imageUrl ? (
                  <Image
                    alt=""
                    fill
                    sizes="(max-width: 560px) 100vw, (max-width: 1000px) 50vw, 33vw"
                    src={plan.imageUrl}
                  />
                ) : null}
              </div>
              <div className="membership-card-body">
                <p className="eyebrow">{plan.audience}</p>
                <h2>{plan.name}</h2>
                <strong className="membership-price">
                  {formatPrice(plan.priceCents)}
                  <small> / year</small>
                </strong>
                <p>{plan.description}</p>
                <CartAddButton
                  item={
                    plan.id
                      ? {
                          id: plan.id,
                          title: plan.name,
                          itemType: "membership",
                          priceCents: plan.priceCents,
                        }
                      : null
                  }
                  label="Add membership"
                />
              </div>
            </article>
          ))}
        </section>

        <p className="small-note membership-note">
          Memberships are tax-deductible charitable donations. They are
          non-refundable and non-transferable. Questions? Contact us at{" "}
          <a href="mailto:info@allenslane.org">info@allenslane.org</a>.
        </p>
      </main>
    </SiteFrame>
  );
}
