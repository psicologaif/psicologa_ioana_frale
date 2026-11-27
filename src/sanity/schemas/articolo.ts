import { defineArrayMember, defineField, defineType } from "sanity";

export const articolo = defineType({
  name: "articolo",
  title: "Articolo",
  type: "document",
  fields: [
    defineField({
      name: "titolo",
      title: "Titolo",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "slug",
      title: "Indirizzo (slug)",
      description: "Parte finale dell'URL dell'articolo. Premi \"Generate\" per crearlo dal titolo.",
      type: "slug",
      options: { source: "titolo", maxLength: 96 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "sottotitolo",
      title: "Sottotitolo",
      type: "string",
    }),
    defineField({
      name: "data",
      title: "Data di pubblicazione",
      type: "date",
      initialValue: () => new Date().toISOString().slice(0, 10),
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "immagine",
      title: "Immagine di copertina",
      type: "image",
      options: { hotspot: true },
      fields: [
        defineField({
          name: "alt",
          title: "Descrizione immagine (per accessibilità)",
          type: "string",
        }),
      ],
    }),
    defineField({
      name: "descrizione",
      title: "Riassunto",
      description: "Breve testo (2-3 righe) mostrato nelle anteprime del blog e nei motori di ricerca. Non compare nella pagina dell'articolo.",
      type: "text",
      rows: 4,
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "corpo",
      title: "Testo dell'articolo",
      type: "array",
      of: [
        defineArrayMember({
          type: "block",
          styles: [
            { title: "Normale", value: "normal" },
            { title: "Titolo sezione", value: "h2" },
            { title: "Sottotitolo sezione", value: "h3" },
            { title: "Citazione", value: "blockquote" },
          ],
          lists: [
            { title: "Elenco puntato", value: "bullet" },
            { title: "Elenco numerato", value: "number" },
          ],
          marks: {
            decorators: [
              { title: "Grassetto", value: "strong" },
              { title: "Corsivo", value: "em" },
            ],
            annotations: [
              {
                name: "link",
                type: "object",
                title: "Link",
                fields: [
                  {
                    name: "href",
                    type: "url",
                    title: "URL",
                    validation: (rule) =>
                      rule.uri({ scheme: ["http", "https", "mailto", "tel"] }),
                  },
                ],
              },
            ],
          },
        }),
      ],
    }),
  ],
  orderings: [
    {
      title: "Data, più recenti",
      name: "dataDesc",
      by: [{ field: "data", direction: "desc" }],
    },
  ],
  preview: {
    select: { title: "titolo", subtitle: "data", media: "immagine" },
  },
});
