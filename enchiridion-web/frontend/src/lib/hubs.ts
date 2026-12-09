// Enchiridion hub addresses (given by Kaasor, Dec 9 2026). `state` matches the delivery zone list's spelling.
export const ENCHIRIDION_HUBS = [
    { city: "Abuja", state: "Federal Capital Territory (Abuja)", address: "Othni Plaza, Wuse Zone 1, Abuja" },
    { city: "Makurdi", state: "Benue", address: "No. 1 Fr. Hunter's Street, Nyiman Layout, Makurdi" },
] as const;

/** The hub a buyer picks up from in this state, if the address is known. */
export const hubForState = (state: string | null | undefined) =>
    ENCHIRIDION_HUBS.find(hub => hub.state === state) ?? null;
