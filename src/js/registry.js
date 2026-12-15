// Registro de componentes del engine.
// Permite que el editor y los generadores de documentación descubran los tags
// definidos sin mantener listas hardcodeadas. No tiene dependencias.

const components = new Map();

/** Registra una clase de componente y la define si todavía no existe. */
export function registerComponent(Class) {
  const tag = Class?.schema?.tag;
  if (!tag) return Class;
  components.set(tag, Class);
  if (!customElements.get(tag)) customElements.define(tag, Class);
  return Class;
}

/** Lista los componentes registrados con su schema. */
export function listComponents() {
  return [...components.values()]
    .map((Class) => ({
      tag: Class.schema.tag,
      category: Class.schema.category ?? 'misc',
      description: Class.schema.description ?? '',
      schema: Class.schema,
      Class,
    }))
    .sort((a, b) => a.category.localeCompare(b.category) || a.tag.localeCompare(b.tag));
}

/** Devuelve la clase registrada para un tag, o la definida en el documento. */
export function getRegisteredComponent(tag) {
  return components.get(tag) ?? customElements.get(tag) ?? null;
}
