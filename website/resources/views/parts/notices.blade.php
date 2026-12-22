@if ($notices->isEmpty())
    <p class="none">এখন কোনো নোটিশ নেই।</p>
@else
    <ul class="rows">
        @foreach ($notices as $notice)
            <li>
                <time datetime="{{ $notice->published_on->toDateString() }}">{{ App\Support\Bn::shortDate($notice->published_on) }}</time>
                <a href="{{ $notice->href() }}">{{ $notice->title }}</a>
                @if ($notice->is_urgent)<em class="hot">জরুরি</em>@elseif ($notice->file)<em>PDF</em>@endif
            </li>
        @endforeach
    </ul>
@endif
