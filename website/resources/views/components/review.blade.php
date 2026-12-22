@props(['review', 'limit' => null])
<article class="review">
    <x-video :id="$review->video()" :href="$review->link" :title="$review->t('name')"/>
    @if (! $review->video() && $review->photo)<img src="{{ App\Support\Media::url($review->photo) }}" alt="" loading="lazy">@endif
    <div>
        @if ($note = $review->t('note'))<blockquote>{{ $limit ? str($note)->limit($review->video() ? $limit : $limit * 2) : $note }}</blockquote>@endif
        <div class="who">
            @if ($review->rating)<x-score :n="$review->rating"/>@endif
            <h3>{{ $review->t('name') }}</h3>
            @if ($review->session)<p>{{ __('Session') }} {{ App\Support\Local::digits($review->session) }}</p>@endif
        </div>
    </div>
</article>
