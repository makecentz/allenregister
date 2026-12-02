// Allens Lane starter designs for the email builder (MJML). Staff can start
// from one of these, then save their own designs as templates.
const head = `<mj-head>
    <mj-attributes>
      <mj-all font-family="Arial, Helvetica, sans-serif" />
      <mj-text font-size="16px" line-height="26px" color="#1d1a1d" />
      <mj-button background-color="#e1252d" color="#ffffff" font-weight="bold" border-radius="999px" inner-padding="14px 28px" />
    </mj-attributes>
  </mj-head>`;

const header = `<mj-section background-color="#1d1a1d" padding="18px 24px">
      <mj-column>
        <mj-text color="#ffffff" font-size="20px" font-weight="bold" align="center">Allens Lane Art Center</mj-text>
      </mj-column>
    </mj-section>`;

export const STARTER_TEMPLATES = [
  {
    id: "newsletter",
    name: "Monthly newsletter",
    mjml: `<mjml>
  ${head}
  <mj-body background-color="#f7f0e8">
    ${header}
    <mj-section background-color="#ffffff" padding="32px 24px 8px">
      <mj-column>
        <mj-text font-size="30px" line-height="36px" font-weight="bold">This month at Allens Lane</mj-text>
        <mj-text>Hi {{first_name|friend}}, here is what is happening in the studios, on stage and in the gallery.</mj-text>
      </mj-column>
    </mj-section>
    <mj-section background-color="#ffffff" padding="8px 24px">
      <mj-column>
        <mj-image src="https://placehold.co/600x320/572d8d/ffffff?text=Classes" alt="Classes" border-radius="12px" />
        <mj-text font-size="20px" font-weight="bold">New classes are open</mj-text>
        <mj-text>Tell families about the newest classes and how to register.</mj-text>
        <mj-button href="https://allenslane.org">See classes</mj-button>
      </mj-column>
      <mj-column>
        <mj-image src="https://placehold.co/600x320/e1252d/ffffff?text=Events" alt="Events" border-radius="12px" />
        <mj-text font-size="20px" font-weight="bold">Coming up on stage</mj-text>
        <mj-text>Share the next performance, exhibition opening or open house.</mj-text>
        <mj-button href="https://allenslane.org">Get tickets</mj-button>
      </mj-column>
    </mj-section>
    <mj-section background-color="#ffffff" padding="8px 24px 32px">
      <mj-column>
        <mj-divider border-color="#e5ddd4" border-width="1px" />
        <mj-text font-size="20px" font-weight="bold">Support the arts in our neighborhood</mj-text>
        <mj-text>Every gift keeps classes affordable and the lights on in the theater.</mj-text>
        <mj-button background-color="#572d8d" href="https://allenslane.org">Give today</mj-button>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`,
  },
  {
    id: "announcement",
    name: "Single announcement",
    mjml: `<mjml>
  ${head}
  <mj-body background-color="#f7f0e8">
    ${header}
    <mj-section background-color="#ffffff" padding="0">
      <mj-column>
        <mj-image src="https://placehold.co/1200x600/572d8d/ffffff?text=Allens+Lane" alt="" padding="0" />
      </mj-column>
    </mj-section>
    <mj-section background-color="#ffffff" padding="32px 24px">
      <mj-column>
        <mj-text font-size="30px" line-height="36px" font-weight="bold" align="center">Big news headline</mj-text>
        <mj-text align="center">Hi {{first_name|friend}}, one or two sentences about the announcement, with the date and what to do next.</mj-text>
        <mj-button href="https://allenslane.org">Learn more</mj-button>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`,
  },
  {
    id: "letter",
    name: "Simple letter",
    mjml: `<mjml>
  ${head}
  <mj-body background-color="#ffffff">
    <mj-section padding="32px 24px">
      <mj-column>
        <mj-text>Dear {{first_name|friend}},</mj-text>
        <mj-text>Write your message here. A plain letter feels personal and works well for thank-yous, reminders and updates from the director.</mj-text>
        <mj-text>Warmly,<br />Allens Lane Art Center</mj-text>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`,
  },
] as const;

export const BLANK_MJML = STARTER_TEMPLATES[2].mjml;
