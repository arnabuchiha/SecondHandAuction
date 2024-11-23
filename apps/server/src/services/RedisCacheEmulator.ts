type CacheData = { [key: string]: any };

export class RedisCacheEmulator {
  private cache: CacheData;

  constructor(initialData: CacheData = {}) {
    this.cache = initialData;
  }

  // Get method to retrieve data by key
  public get(key: string): any {
    return this.cache[key] || null;
  }

  // Set method to update data in the cache
  public set(key: string, value: any): void {
    this.cache[key] = value;
  }

  // Update a specific field in the cache
  public updateField(key: string, field: string, newValue: any): void {
    if (!this.cache[key]) {
      throw new Error(`Key ${key} does not exist in the cache.`);
    }
    if (typeof this.cache[key] !== "object") {
      throw new Error(`Key ${key} is not an object and cannot have fields.`);
    }

    this.cache[key][field] = newValue;
  }
}
