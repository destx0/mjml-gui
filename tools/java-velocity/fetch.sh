#!/usr/bin/env sh
# Download Apache Velocity (Java) and its dependencies into lib/ (git-ignored).
# Used by tests/specs/mah-java.test.ts to render the .vm export the way the
# Java pipeline does. Needs a JDK (11+) on PATH to run the test.
set -e
cd "$(dirname "$0")"
mkdir -p lib
M=https://repo1.maven.org/maven2
get() { [ -f "lib/$2" ] || curl -fsSL "$M/$1/$2" -o "lib/$2"; }
get org/apache/velocity/velocity-engine-core/2.4.1 velocity-engine-core-2.4.1.jar
get org/apache/commons/commons-lang3/3.17.0 commons-lang3-3.17.0.jar
get org/slf4j/slf4j-api/1.7.36 slf4j-api-1.7.36.jar
get org/slf4j/slf4j-nop/1.7.36 slf4j-nop-1.7.36.jar
echo "Velocity jars in $(pwd)/lib"
