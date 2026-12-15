// eslint-disable-next-line @typescript-eslint/no-require-imports -- config-plugins zijn CommonJS.
const { addSigning } = require('./withReleaseSigning.js') as {
  addSigning: (gradle: string) => string;
};

const GRADLE = `android {\n    buildTypes {\n        release {}\n    }\n}\n\ndependencies {\n    implementation("x")\n}\n`;

describe('release-ondertekening', () => {
  it('leest de sleutel alleen uit omgevingsvariabelen', () => {
    // Act
    const result = addSigning(GRADLE);

    // Assert
    expect(result).toContain('System.getenv("QWEON_UPLOAD_STORE_FILE")');
    expect(result).toContain('System.getenv("QWEON_UPLOAD_STORE_PASSWORD")');
    expect(result).not.toMatch(/storePassword\s+['"]/);
    expect(result.indexOf('qweon-release-signing')).toBeLessThan(
      result.indexOf('\ndependencies {'),
    );
  });

  it('voegt het blok maar één keer toe', () => {
    expect(addSigning(addSigning(GRADLE))).toBe(addSigning(GRADLE));
  });

  it('weigert een build.gradle zonder dependencies-blok', () => {
    expect(() => addSigning('android {}')).toThrow(/dependencies/);
  });
});
