# Streams

The two ends of a web stream in a test. The package owns the control of one end and the release of the other. The stream itself is the `ReadableStream` of the platform.

## Language

**Source**:
The end that produces chunks, under the control of the test. The code under test reads its `stream`.
_Avoid_: Mock stream (the stream is real), producer, controller

**Reader**:
The end that a test reads. It locks a stream until its disposal, and it reads a chunk only when the test asks for one.
_Avoid_: Consumer, collector

**Chunk**:
One value of a stream, as the [Streams Standard](https://streams.spec.whatwg.org/#chunk) names it.
_Avoid_: Message, item

**Cancel**:
The signal from the reading end that it wants no more chunks. The state of the source becomes `cancelled`.
_Avoid_: Abort (the word for a writable stream), close

**State**:
The last signal of a source: `open`, `closed`, `errored` or `cancelled`. A closed source can still have chunks that nothing has read.
_Avoid_: Status (how a collected stream ended: `completed` or `errored`)
