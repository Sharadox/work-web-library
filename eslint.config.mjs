import { reactLibraryConfiguration } from "@sharadox/es-lint-configuration-web-library/react-library";
import { databaseEsLintPlugin } from "@sharadox/database-web-library/es-lint-plugin";

export default [...reactLibraryConfiguration(), ...databaseEsLintPlugin.configs.recommended];
