@extends('staff.layout')
@section('title', __('Get reviews from YouTube'))
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.records.index', 'review') }}">{{ App\Support\Panel::spec('review')['label'] }}</a></p>
    <h1>{{ __('Get reviews from YouTube') }}</h1>
    @if ($daily)
        <form class="note daily" method="post" action="{{ route('staff.reviews.daily') }}">
            @csrf @method('DELETE')
            <span>{{ __('Once a day') }} <a href="{{ $daily['url'] }}" target="_blank" rel="noopener">{{ __('this playlist') }}</a> {{ __('is checked. New videos join the reviews as "Not on the site"; check the name and rating, then switch them on.') }}</span>
            <button class="link">{{ __('Stop') }}</button>
        </form>
    @endif
    <form class="from">
        <label for="from">{{ __('Link of a playlist, or links of videos (one on each line)') }}</label>
        <textarea id="from" name="from" rows="3" required maxlength="5000" placeholder="https://www.youtube.com/playlist?list=…">{{ $from }}</textarea>
        <p class="hint">{{ __('A playlist gives 15 videos at a time. If it has more, put the links of the others here. The playlist must be Public on YouTube.') }}</p>
        <button class="btn">{{ __('Show the videos') }}</button>
    </form>
    @if ($problem)
        <p class="bad" role="alert">{{ $problem }}</p>
    @elseif ($from !== '')
        <form method="post" action="{{ route('staff.reviews.import') }}" data-guard class="fetched">
            @csrf
            <h2>{{ $new ? trans_choice(':new new video|:new new videos', count($new), ['new' => Local::digits(count($new))]) : __('No new videos') }}</h2>
            <p class="hint">
                @if ($already = count($found) - count($new)){{ trans_choice(':already is already in the reviews, so it is not shown.|:already are already in the reviews, so they are not shown.', $already, ['already' => Local::digits($already)]) }} @endif
                @if ($new){{ __('Keep the ticks on those you want. From the YouTube title, keep only the trainee\'s name.') }}@elseif (! $found){{ __('The videos may be Private or deleted.') }}@endif
            </p>
            <ul class="videos">
                @foreach ($new as $id => $title)
                    <li>
                        <label class="pick">
                            <input type="checkbox" name="videos[{{ $id }}][add]" value="1" @checked(! old('videos') || old("videos.$id.add")) aria-label="{{ __('Get: :title', ['title' => $title]) }}">
                            <img src="https://i.ytimg.com/vi/{{ $id }}/mqdefault.jpg" alt="" width="320" height="180" loading="lazy">
                        </label>
                        <div>
                            <input name="videos[{{ $id }}][name]" value="{{ old("videos.$id.name", $title) }}" maxlength="200" aria-label="{{ __('Name') }}">
                            <select name="videos[{{ $id }}][rating]" aria-label="{{ __('Rating') }}">
                                <option value="">{{ __('No rating') }}</option>
                                @foreach (range(5, 1) as $n)<option value="{{ $n }}" @selected(old("videos.$id.rating") == $n)>{{ trans_choice(':n star|:n stars', $n, ['n' => Local::digits($n)]) }}</option>@endforeach
                            </select>
                            <a href="https://www.youtube.com/watch?v={{ $id }}" target="_blank" rel="noopener">{{ __('Watch') }}</a>
                        </div>
                    </li>
                @endforeach
            </ul>
            @if ($list)
                <input type="hidden" name="list" value="{{ $from }}">
                <label class="check"><input type="checkbox" name="daily" value="1" @checked(($daily['id'] ?? null) === $list)> {{ __('Check this playlist every day for new videos') }}</label>
                <p class="hint">{{ __('They are not on the site until you switch them on. On YouTube, keep "Add new videos to top of playlist" on in the playlist\'s settings, so that new ones are among the first 15.') }}</p>
            @endif
            @if ($new || $list)<div class="save"><button class="btn">{{ $new ? __('Add the selected ones') : __('Save') }}</button></div>@endif
        </form>
    @endif
@endsection
