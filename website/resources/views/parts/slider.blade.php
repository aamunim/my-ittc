{{-- The large picture of the Gold and the Black design. The Black one always has its words in the middle. $frames: see Item::frame(). --}}
@php
    use App\Support\Media;
    use Illuminate\Support\Arr;
    $of = fn ($key) => isset(config("site.home.slider.$key.of")[$site->get($key)]) ? $site->get($key) : config("site.home.slider.$key.2");
    $black = $site->design === 'gha';
    $design = $black ? 'middle' : $of('slider_design');
    $high = $black ? ['low' => '560px', 'middle' => '700px', 'high' => '820px', 'screen' => '100svh'] : ['low' => '440px', 'middle' => '560px', 'high' => '680px', 'screen' => 'calc(100svh - 216px)'];
    $move = $of('slider_move');
    $many = $frames->count() > 1;
    $auto = $many && $site->get('slider_auto');
    $own = $site->get('hero_image');
    // The first heading is the page's; without one the page still has a name.
    $main = $frames->search(fn ($f) => filled($f['heading']));
    // A picture shown whole gives the slider its height; one that is cut takes the height that is set.
    $whole = $frames->filter(fn ($f) => $f['whole'] ?? false)->count();
    $allWhole = $whole === $frames->count();
    $seconds = min(30, max(3, (int) $site->get('slider_seconds')));
@endphp
<section @class(['stage', "s-$design", "mv-$move", 'feet' => $frames->contains(fn ($f) => filled($f['foot'])), 'one' => ! $many, 'posters' => $whole, 'fits' => $allWhole]) data-slides data-seconds="{{ $seconds }}" @if ($auto) data-auto @endif
    aria-label="{{ __('News of the college') }}" style="--s:{{ $seconds }}s;--h:{{ $high[$of('slider_height')] }}">
    @if ($main === false)<h1 class="sr">{{ $site->get('name') }}</h1>@endif
    <div class="frames">
        @foreach ($frames as $i => $f)
            @php
                $image = $f['image'] ?? $own;
                // The Black design's letters are very large: a long heading has smaller ones, and Bangla more room between its lines, on an English page too.
                $long = $black ? preg_match_all('/\X/u', (string) $f['heading']) : 0;
                $size = Arr::toCssClasses(['long' => $long > 34 && $long <= 60, 'longer' => $long > 60, 'bangla' => $black && preg_match('/\p{Bengali}/u', (string) $f['heading'])]);
                $said = filled($f['heading']) || filled($f['note']) || $f['buttons'];
            @endphp
            <div @class(['frame', 'at-'.($design === 'middle' ? 'middle' : $f['side']), 'on' => $loop->first, 'bare' => ! $said, 'footed' => filled($f['foot']), 'upright' => $f['phone'], 'whole' => $f['whole'] ?? false]) style="--dark:{{ $f['dark'] / 100 }}" @if (! $loop->first) inert @endif>
                @if ($f['whole'] ?? false)
                    @php $alone = ! $said && blank($f['foot']) && $f['url']; @endphp
                    <picture class="behind" aria-hidden="true">
                        @if ($f['phone'])<source media="(max-width:860px)" srcset="{{ Media::url($f['phone']) }}">@endif
                        <img src="{{ Media::url($image) }}" alt="" loading="lazy">
                    </picture>
                    <{!! $alone ? 'a href="'.e($f['url']).'"' : 'div' !!} class="poster"><picture>
                        @if ($f['phone'])<source media="(max-width:860px)" srcset="{{ Media::url($f['phone']) }}" {!! Media::size($f['phone']) !!}>@endif
                        <img src="{{ Media::url($image) }}" alt="{{ $f['name'] }}" {!! Media::size($image) !!} @if ($loop->first) fetchpriority="high" @else loading="lazy" @endif>
                    </picture></{{ $alone ? 'a' : 'div' }}>
                @elseif ($image)
                    <picture>
                        @if ($f['phone'])<source media="(max-width:860px)" srcset="{{ Media::url($f['phone']) }}">@endif
                        <img src="{{ Media::url($image) }}" alt="" @if ($loop->first) fetchpriority="high" @else loading="lazy" @endif>
                    </picture>
                @endif
                <div class="veil"></div>
                @if ($said)
                    <div class="wrap words"><div>
                        @if (filled($f['heading']))<{{ $i === $main ? 'h1' : 'h2' }}{!! $size ? " class=\"$size\"" : '' !!}>{{ $f['heading'] }}</{{ $i === $main ? 'h1' : 'h2' }}>@endif
                        @if (filled($f['note']))<p>{!! nl2br(e($f['note'])) !!}</p>@endif
                        @if ($f['buttons'])<p class="acts">@foreach ($f['buttons'] as [$text, $url, $look])@if ($black && in_array($look, ['gold', 'clear']))<a class="to" href="{{ $url }}"><span>{{ $text }}</span></a> @else <a class="btn {{ in_array($look, ['gold', 'clear']) ? $look : "look-$look" }}" href="{{ $url }}">{{ $text }}@if ($loop->first) <x-arrow/>@endif</a> @endif @endforeach</p>@endif
                    </div></div>
                @endif
                @if (filled($f['foot']))
                    <{!! $f['url'] ? 'a href="'.e($f['url']).'"' : 'div' !!} class="foot"><span class="wrap">@if ($f['small'])<small>{{ $f['small'] }}</small>@endif<strong>{{ $f['foot'] }}</strong></span></{{ $f['url'] ? 'a' : 'div' }}>
                @endif
            </div>
        @endforeach
    </div>
    @if ($many && $design === 'list')
        <div class="thumbs">
            @foreach ($frames as $i => $f)
                <button type="button" data-to="{{ $i }}" @if ($loop->first) aria-current="true" @endif>@if ($image = $f['image'] ?? $own)<img src="{{ Media::url($image) }}" alt="" loading="lazy">@endif<span>{{ $f['name'] ?: __('Slide :n', ['n' => App\Support\Local::digits($i + 1)]) }}</span></button>
            @endforeach
        </div>
    @endif
    <div class="knobs" hidden>
        @if ($many && $site->get('slider_arrows'))
            <button class="turn" type="button" data-turn="-1" aria-label="{{ __('Previous picture') }}"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
            <button class="turn" type="button" data-turn="1" aria-label="{{ __('Next picture') }}"><svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
        @endif
        @if ($many && $site->get('slider_dots'))
            <span class="dots">@foreach ($frames as $i => $f)<button type="button" data-to="{{ $i }}" aria-label="{{ __('Slide :n', ['n' => App\Support\Local::digits($i + 1)]) }}" @if ($loop->first) aria-current="true" @endif></button>@endforeach</span>
        @endif
        @if ($auto || ($move === 'zoom' && ! $allWhole))
            <button type="button" data-pause data-play="{{ __('Play') }}" aria-label="{{ __('Pause') }}"><svg class="i" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></svg><svg class="i" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></button>
        @endif
    </div>
</section>
