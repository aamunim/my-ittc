{{-- On every page of the site: the four ways that stay at the foot of a phone (a row above the footer on a computer), and the helpline. --}}
@php
    use App\Support\{Learn, Local};
    $asset = fn ($file) => asset($file).'?v='.filemtime(public_path($file));
    $at = fn (string $path) => request()->is($path, "$path/*", "bn/$path", "bn/$path/*");
    $ways = array_filter([
        ['home', __('Home'), __('Home'), route('home'), url()->current() === rtrim(route('home'), '/')],
        Learn::state() === 'on' ? ['school', __('LMS'), __('LMS'), route('learn.today'), $at('learn')] : null,
        ['stack', __('Repository'), __("Teachers' repository"), route('teachers.index'), $at('teachers')],
        $site->hasFaq() ? ['quiz', __('FAQ'), __('FAQ'), route('list', 'faq'), $at('faq')] : null,
    ]);
    $people = $site->helpline();
@endphp
<link rel="stylesheet" href="{{ $asset('css/bottom.css') }}">
<nav class="ways4" aria-label="{{ __('Quick menu') }}">
    @foreach ($ways as [$icon, $short, $long, $to, $here])
        <a href="{{ $to }}" @if ($here) aria-current="page" @endif><x-icon :name="$icon"/><span class="short">{{ $short }}</span><span class="long">{{ $long }}</span></a>
    @endforeach
</nav>
@if ($people)
    <details class="helpline">
        <summary aria-label="{{ __('Helpline') }}"><x-icon name="phone"/><x-icon name="close"/></summary>
        <div>
            <p><b>{{ $site->get('helpline_title') ?: __('Helpline') }}</b>{{ $site->get('helpline_text') }}</p>
            <ul>
                @foreach ($people as $one)
                    <li>
                        <span><b>{{ $one['name'] }}</b>{{ $one['phone'] }}@if ($one['hours'])<small>{{ $one['hours'] }}</small>@endif</span>
                        <a class="call" href="tel:+{{ $site::dial($one['phone']) }}" aria-label="{{ __('Call :name', ['name' => $one['name']]) }}"><x-icon name="phone"/></a>
                        @if ($one['whatsapp'])<a class="wa" href="https://wa.me/{{ $site::dial($one['whatsapp']) }}" target="_blank" rel="noopener" aria-label="{{ __('WhatsApp :name', ['name' => $one['name']]) }}"><x-icon name="whatsapp"/></a>@endif
                    </li>
                @endforeach
            </ul>
        </div>
    </details>
@endif
<script src="{{ $asset('js/bottom.js') }}" defer></script>
