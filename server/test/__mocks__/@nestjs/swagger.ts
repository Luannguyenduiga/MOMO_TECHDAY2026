const noop = () => () => {};
const noopClass = () => (_target: any) => {};

export const ApiTags = noop;
export const ApiBearerAuth = noop;
export const ApiOkResponse = noop;
export const ApiCreatedResponse = noop;
export const ApiProperty = noop;
export const ApiPropertyOptional = noop;
export const DocumentBuilder = class {
  setTitle() { return this; }
  setDescription() { return this; }
  setVersion() { return this; }
  addBearerAuth() { return this; }
  build() { return {}; }
};
export const SwaggerModule = {
  setup: () => {},
  createDocument: () => ({}),
};
