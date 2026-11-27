import { defineField, defineType } from "sanity";

export const recensione = defineType({
  name: "recensione",
  title: "Recensione",
  type: "document",
  fields: [
    defineField({
      name: "nome",
      title: "Iniziali",
      description: "Solo le iniziali, es. \"M.R.\"",
      type: "string",
      validation: (rule) => rule.required().max(10),
    }),
    defineField({
      name: "testo",
      title: "Recensione",
      type: "text",
      rows: 5,
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "voto",
      title: "Voto (1-5)",
      type: "number",
      initialValue: 5,
      validation: (rule) => rule.required().integer().min(1).max(5),
    }),
    defineField({
      name: "ordine",
      title: "Ordine",
      description: "Numero più basso = mostrata prima.",
      type: "number",
    }),
  ],
  orderings: [
    {
      title: "Ordine",
      name: "ordineAsc",
      by: [{ field: "ordine", direction: "asc" }],
    },
  ],
  preview: {
    select: { title: "nome", subtitle: "testo" },
  },
});
