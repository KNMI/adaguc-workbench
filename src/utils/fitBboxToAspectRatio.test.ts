import { fitBboxToAspectRatio } from './fitBboxToAspectRatio';

describe('fitBboxToAspectRatio', () => {
  it('widens a box that is too tall, around its middle', () => {
    expect(
      fitBboxToAspectRatio({ left: 0, bottom: 0, right: 10, top: 10 }, 2),
    ).toEqual({ left: -5, bottom: 0, right: 15, top: 10 });
  });

  it('heightens a box that is too wide, around its middle', () => {
    expect(
      fitBboxToAspectRatio({ left: 0, bottom: 0, right: 40, top: 10 }, 2),
    ).toEqual({ left: 0, bottom: -5, right: 40, top: 15 });
  });
});
