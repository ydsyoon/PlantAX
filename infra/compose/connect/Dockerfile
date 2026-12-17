ARG CP_VERSION=7.9.11
FROM confluentinc/cp-kafka-connect:${CP_VERSION}
RUN confluent-hub install --no-prompt --component-dir /usr/share/confluent-hub-components confluentinc/kafka-connect-mqtt:1.7.11
