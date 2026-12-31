export interface FleetItem {
    id: string;
    customer?: string | null;
    meta?: {
      note?: string;
      state?: string;
      location?: string;
      [key: string]: unknown;
    };
  }
  
  export interface ExtraSection {
    key: string;
    title: string;
    type: 'key_value' | 'equipment_status' | string;
    items: Array<{
      label?: string;
      value?: string | number;
      name?: string;
      status?: string;
      mode?: string | null;
    }>;
  }
  
  export interface PlantStatusPayload {
    header: {
      inlet_pressure_bar?: number | string;
      loading_pressure_bar?: number | string;
      officers_on_duty?: string[];
    };
    skids: {
      loading: { customer: FleetItem[]; gastech: FleetItem[]; on_hold: FleetItem[] };
      loaded: { customer: FleetItem[]; gastech: FleetItem[] };
      empty: { customer: FleetItem[]; gastech: FleetItem[] };
      new_loaded: FleetItem[];
      washing: FleetItem[];
      maintenance: FleetItem[];
    };
    trucks: {
      on_ground: FleetItem[];
      standby: FleetItem[];
      in_transit: FleetItem[];
      returning: FleetItem[];
      maintenance: FleetItem[];
    };
    extra_sections: ExtraSection[];
  }
  
  function formatSkid(item: FleetItem): string {
    const base = item.customer ? `${item.customer}(${item.id})` : item.id;
    return item.meta?.note ? `${base} (${item.meta.note})` : base;
  }
  
  function formatWashingSkid(item: FleetItem): string {
    const base = item.customer ? `${item.customer}(${item.id})` : item.id;
    const details = [item.meta?.state, item.meta?.note].filter(Boolean).join(' - ');
    return details ? `${base}(${details})` : base;
  }
  

  function formatMaintSkid(item: FleetItem): string {
    const details = [item.meta?.state, item.meta?.note].filter(Boolean).join('; ');
    return details ? `${item.id}(${details})` : item.id;
  }
  
  function formatTruck(item: FleetItem): string {
    if (item.meta?.location) return `${item.id}(${item.meta.location})`;
    if (item.meta?.note) return `${item.id}(${item.meta.note})`;
    return item.id;
  }
  
  function joinList(items: string[], separator = ', ', wrapEvery = 5): string {
    if (items.length === 0) return '';
  
    // If using newline separator (like transit trucks), don't chunk
    if (separator === '\n' || wrapEvery <= 0) {
      return items.join(separator);
    }
  
    const lines: string[] = [];
    for (let i = 0; i < items.length; i += wrapEvery) {
      lines.push(items.slice(i, i + wrapEvery).join(separator));
    }
    return lines.join(',\n');
  }
  
  
  function formatExtraSection(section: ExtraSection): string {
    if (section.type === 'equipment_status') {
      const lines = section.items.map((eq) => {
        const modeText = eq.mode ? `(${eq.mode})` : '';
        return `*${eq.name}:* ${eq.status}${modeText}`;
      });
      return `*${section.title}*\n\n${lines.join('\n')}`;
    }
  
    // Default: key_value section (e.g., LANDING GEAR BOX)
    const lines = section.items.map((row) => `*${row.label}*: ${row.value}`);
    return `\`${section.title}\`\n\n${lines.join('\n')}`;
  }
  
  export function formatPlantStatusWhatsApp(data: PlantStatusPayload): string {
    const { header, skids, trucks, extra_sections } = data;
  
    const blocks: string[] = [
      '`PLANT STATUS`',
      `*INLET PRESSURE*: ${header.inlet_pressure_bar ?? '-'} bar`,
  
      [
        `\`SKIDS LOADING AT\` ${header.loading_pressure_bar ?? 0} BAR`,
        `*[Customer Skid]*: ${joinList(skids.loading.customer.map(formatSkid))}`,
        `*[Gastech Skid]*: ${joinList(skids.loading.gastech.map(formatSkid))}`,
        `*[On Hold]*: ${joinList(skids.loading.on_hold.map(formatSkid))}`,
      ].join('\n\n'),
  
      [
        '`SKIDS LOADED`',
        `*[Customer Skid]*:\n${joinList(skids.loaded.customer.map(formatSkid))}`,
        `*[Gastech Skid]*:\n${joinList(skids.loaded.gastech.map(formatSkid))}`,
      ].join('\n\n'),
  
      [
        '`SKIDS EMPTY`',
        `*[Customer Skid]*:\n${joinList(skids.empty.customer.map(formatSkid))}`,
        `*[Gastech Skid]*:\n${joinList(skids.empty.gastech.map(formatSkid))}`,
      ].join('\n\n'),
  
      `\`NEW LOADED SKIDS\`:\n${joinList(skids.new_loaded.map(formatSkid))}`,
  
      `\`TRUCKS ON GROUND\`\n${joinList(trucks.on_ground.map(formatTruck))}`,
  
      `\`STANDBY TRUCKS (NO DRIVERS)\`\n${joinList(trucks.standby.map(formatTruck))}`,
  
      `\`TRUCKS IN TRANSIT\` :\n${joinList(trucks.in_transit.map(formatTruck), '\n')}`,
  
      `\`RETURNING TRUCKS\`:\n${joinList(trucks.returning.map(formatTruck), '\n')}`,
  
      [
        '`MAINTENANCE`',
        `*[SKIDS]*:\n${joinList(skids.maintenance.map(formatMaintSkid))}`,
        `*[TRUCKS]*:\n${joinList(trucks.maintenance.map(formatTruck))}`,
      ].join('\n\n'),
  
      `\`SKIDS FOR WASHING\`\n${joinList(skids.washing.map(formatWashingSkid))}`,
    ];
  
    // Append all dynamic extra sections (Landing Gear Box, Compressors, etc.)
    for (const section of extra_sections ?? []) {
      blocks.push(formatExtraSection(section));
    }
  
    // Footer: Officers on duty
    const officers = header.officers_on_duty?.join('/') ?? '';
    blocks.push(`\`LOGISTICS OFFICER ON DUTY\`:\n*${officers}*`);
  
    return blocks.join('\n\n\n');
  }
  